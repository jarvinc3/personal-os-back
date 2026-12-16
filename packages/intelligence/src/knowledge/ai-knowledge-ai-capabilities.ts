import { Injectable } from '@nestjs/common';
import {
  AiCapabilityError,
  defineAiAction,
  type AiActionPreview,
  type AiCapabilityDefinition,
  type AiCapabilityProvider,
  type AiExecutionContext,
  type JsonObject,
  type JsonValue,
} from '@personal-os/contracts';
import { PrismaService } from '@personal-os/database';
import { z } from 'zod';
import { IRREVERSIBLE_WARNING } from '../capabilities/ai-capability-preview';
import {
  AI_MODULE_SLUG,
  isAiModuleEnabled,
} from '../capabilities/ai-module-availability';
import { AiDataDeletionService } from './ai-data-deletion.service';
import { AiKnowledgeService } from './ai-knowledge.service';
import {
  knowledgeExportDefinition,
  knowledgeListDefinition,
} from './ai-knowledge-ai-reads';

/** La oferta de exportar antes de borrar: la tarjeta la muestra siempre. */
const EXPORT_OFFER =
  'Puedes exportar tus datos de IA y correo antes de borrarlos desde Ajustes → Inteligencia → Exportar. La exportación es opcional: si no la pides, el borrado sigue igual.';

const DELETE_INPUT = z.object({}).strict();

const DELETE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  deleted: { type: 'boolean' },
  deletedConversations: { type: 'number' },
  deletedActions: { type: 'number' },
  deletedMessages: { type: 'number' },
};

type KnowledgeCounts = {
  knowledge: number;
  memories: number;
  messages: number;
  conversations: number;
  actions: number;
};

/**
 * Las acciones del agente sobre sus propios datos: leer y exportar su
 * conocimiento y borrar el de IA, con confirmación obligatoria y la oferta de
 * exportar primero (#641, #718). Vaciar los datos de la cuenta y resetear el
 * correo quedan fuera del agente.
 */
@Injectable()
export class AiKnowledgeAiCapabilities implements AiCapabilityProvider {
  readonly moduleSlug = AI_MODULE_SLUG;

  constructor(
    private readonly prisma: PrismaService,
    private readonly deletion: AiDataDeletionService,
    private readonly knowledge: AiKnowledgeService,
  ) {}

  describe(): readonly AiCapabilityDefinition[] {
    return [
      this.knowledgeDeleteDefinition(),
      knowledgeListDefinition({ knowledge: this.knowledge }),
      knowledgeExportDefinition({ deletion: this.deletion }),
    ];
  }

  isAvailable(ctx: AiExecutionContext): Promise<boolean> {
    return isAiModuleEnabled(this.prisma, ctx.userId);
  }

  /**
   * El registry ejecuta el manejador declarado; esta ruta queda para quien llame
   * al proveedor directamente y valida igual que la definición.
   */
  async execute(
    ctx: AiExecutionContext,
    capabilityId: string,
    args: unknown,
  ): Promise<JsonValue> {
    const definition = this.describe().find(
      (candidate) => candidate.id === capabilityId,
    );
    if (!definition?.handler) {
      throw new AiCapabilityError(
        'CAPABILITY_NOT_FOUND',
        `Unknown AI capability ${capabilityId}`,
        { capabilityId },
      );
    }
    return definition.handler(ctx, definition.validateInput(args));
  }

  private knowledgeDeleteDefinition(): AiCapabilityDefinition {
    return defineAiAction({
      id: 'ai_knowledge_delete',
      moduleSlug: this.moduleSlug,
      title: 'Borrar el conocimiento de IA',
      version: 1,
      description:
        'Borra los datos de IA del dueño: el conocimiento proyectado, las memorias, los correos analizados, las conversaciones y el historial de acciones. Antes de proponerlo, ofrece exportar desde Ajustes → Inteligencia → Exportar: la exportación es opcional y no bloquea el borrado. No se puede deshacer, así que siempre pide confirmación.',
      input: {
        jsonSchema: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
        parse: (value: unknown) => DELETE_INPUT.parse(value),
      },
      outputSchema: {
        type: 'object',
        properties: { ...DELETE_RESULT_PROPERTIES },
        required: Object.keys(DELETE_RESULT_PROPERTIES),
        additionalProperties: false,
      },
      effect: 'WRITE',
      actionPolicy: 'CONFIRM_REQUIRED',
      reversibility: 'IRREVERSIBLE',
      confirmation: 'ALWAYS',
      handler: (ctx) => this.deleteKnowledge(ctx),
      preview: (ctx) => this.knowledgePreview(ctx),
    });
  }

  private async knowledgePreview(
    ctx: AiExecutionContext,
  ): Promise<AiActionPreview> {
    const counts = await this.counts(ctx.userId);
    const parts = listedCounts(counts);
    return {
      summary: deletionSummary(parts),
      total:
        counts.conversations +
        counts.memories +
        counts.messages +
        counts.knowledge +
        counts.actions,
      examples: [],
      warnings: [IRREVERSIBLE_WARNING, EXPORT_OFFER],
    };
  }

  /**
   * El borrado no se lleva la fila de su propia acción: es el registro de la
   * operación, y sin ella el historial perdería el rastro del borrado.
   */
  private async deleteKnowledge(ctx: AiExecutionContext): Promise<JsonObject> {
    const deletion = await this.deletion.deleteMyData(ctx.userId, {
      keepActionIds: [ctx.invocationId],
    });
    return {
      deleted: deletion.deleted,
      deletedConversations: deletion.deletedConversations,
      deletedActions: deletion.deletedActions,
      deletedMessages: deletion.deletedMessages,
    };
  }

  private async counts(userId: string): Promise<KnowledgeCounts> {
    const where = { userId };
    const [knowledge, memories, messages, conversations, actions] =
      await Promise.all([
        this.prisma.aiKnowledge.count({ where }),
        this.prisma.aiMemory.count({ where }),
        this.prisma.aiEmailMessage.count({ where }),
        this.prisma.aiConversation.count({ where }),
        this.prisma.aiAction.count({ where }),
      ]);
    return { knowledge, memories, messages, conversations, actions };
  }
}

/** Lo que se borra, contado con su sustantivo; un tipo sin filas no se nombra. */
function listedCounts(counts: KnowledgeCounts): readonly string[] {
  return [
    countPhrase(counts.conversations, 'conversación', 'conversaciones'),
    countPhrase(counts.memories, 'memoria', 'memorias'),
    countPhrase(counts.messages, 'correo analizado', 'correos analizados'),
    countPhrase(
      counts.knowledge,
      'dato de conocimiento',
      'datos de conocimiento',
    ),
    countPhrase(counts.actions, 'acción del agente', 'acciones del agente'),
  ].flatMap((phrase) => (phrase === null ? [] : [phrase]));
}

function deletionSummary(parts: readonly string[]): string {
  if (parts.length === 0) {
    return 'Se borran tus datos de IA; no queda nada que borrar';
  }
  return `Se borran tus datos de IA: ${listPhrase(parts)}`;
}

function countPhrase(
  count: number,
  singular: string,
  plural: string,
): string | null {
  if (count === 0) {
    return null;
  }
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Una lista en español: «a, b y c». */
function listPhrase(parts: readonly string[]): string {
  if (parts.length <= 1) {
    return parts[0] ?? '';
  }
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}
