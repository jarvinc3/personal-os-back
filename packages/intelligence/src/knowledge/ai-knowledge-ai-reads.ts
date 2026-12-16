import {
  AiCapabilityError,
  defineAiAction,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import { intelligenceActionInput } from '../capabilities/ai-action-input';
import { runIntelligenceAction } from '../capabilities/ai-capability-errors';
import {
  readJsonObject,
  toJsonObject,
} from '../capabilities/ai-capability-json';
import { AI_MODULE_SLUG } from '../capabilities/ai-module-availability';
import type { AiDataDeletionService } from './ai-data-deletion.service';
import type { AiKnowledgeService } from './ai-knowledge.service';

/** Tope por alcance en la lectura del conocimiento: el modelo no necesita más. */
const KNOWLEDGE_LIST_LIMIT = 50;

const EMPTY_INPUT = z.object({}).strict();

type KnowledgeRow = Awaited<
  ReturnType<AiKnowledgeService['listForUser']>
>['personal'][number];

/** Lo que el modelo necesita de un dato de conocimiento, sin versiones internas. */
function knowledgeItemView(item: KnowledgeRow): JsonObject {
  return toJsonObject({
    id: item.id,
    scope: item.scope,
    knowledgeType: item.knowledgeType,
    knowledgeKey: item.knowledgeKey,
    state: item.state,
    payload: item.payload,
    messagesSeen: item.messagesSeen,
    humanVerifiedCount: item.humanVerifiedCount,
    promotedBy: item.promotedBy,
    updatedAt: item.updatedAt,
  });
}

export function knowledgeListDefinition({
  knowledge,
}: {
  knowledge: AiKnowledgeService;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'ai_knowledge_list',
    title: 'Consultar tu conocimiento de IA',
    description: `Lee el conocimiento propio y el GLOBAL estable, hasta ${KNOWLEDGE_LIST_LIMIT} datos por alcance. Es una lectura: no pide confirmación ni crea acciones.`,
    moduleSlug: AI_MODULE_SLUG,
    version: 1,
    input: intelligenceActionInput(EMPTY_INPUT),
    outputSchema: { type: 'object' },
    effect: 'READ',
    handler: (ctx) => executeKnowledgeList({ knowledge, ctx }),
  });
}

export function knowledgeExportDefinition({
  deletion,
}: {
  deletion: AiDataDeletionService;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'ai_knowledge_export',
    title: 'Exportar tus datos de IA',
    description:
      'Devuelve en JSON la exportación de tus propios datos de IA y correo, con el mismo contenido que la ruta de exportación. Es una lectura y nunca incluye datos de otra cuenta.',
    moduleSlug: AI_MODULE_SLUG,
    version: 1,
    input: intelligenceActionInput(EMPTY_INPUT),
    outputSchema: { type: 'object' },
    effect: 'READ',
    handler: (ctx) => executeKnowledgeExport({ deletion, ctx }),
  });
}

async function executeKnowledgeList({
  knowledge,
  ctx,
}: {
  knowledge: AiKnowledgeService;
  ctx: AiExecutionContext;
}): Promise<JsonObject> {
  const result = await runIntelligenceAction({
    run: () => knowledge.listForUser(ctx.userId),
  });
  return toJsonObject({
    personal: result.personal
      .slice(0, KNOWLEDGE_LIST_LIMIT)
      .map(knowledgeItemView),
    global: result.global.slice(0, KNOWLEDGE_LIST_LIMIT).map(knowledgeItemView),
  });
}

async function executeKnowledgeExport({
  deletion,
  ctx,
}: {
  deletion: AiDataDeletionService;
  ctx: AiExecutionContext;
}): Promise<JsonObject> {
  const chunks: string[] = [];
  await runIntelligenceAction({
    run: () =>
      deletion.streamExportForUser(ctx.userId, (chunk) => {
        chunks.push(chunk);
      }),
  });
  let parsed: unknown;
  try {
    parsed = JSON.parse(chunks.join(''));
  } catch (error) {
    throw new AiCapabilityError(
      'CAPABILITY_EXECUTION_FAILED',
      'The AI data export could not be read as JSON',
      { cause: error instanceof Error ? error.message : String(error) },
    );
  }
  const exported = readJsonObject(parsed);
  if (!exported) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_OUTPUT',
      'The AI data export is not an object',
      {},
    );
  }
  return exported;
}
