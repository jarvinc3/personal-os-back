import type {
  AiCapabilityDescriptor,
  AiCapabilityRegistryPort,
  AiConversationMessage,
  AiExecutionContext,
  JsonObject,
} from '@personal-os/contracts';
import { AiContextAssembler } from '../conversations/application/ai-context-assembler';

/** Contexto fijo del ejecutor: no hay usuario real detrás de la evaluación. */
export const EVALUATION_EXECUTION_CONTEXT: AiExecutionContext = {
  userId: 'ai-evaluation',
  invocationId: 'ai-evaluation',
  correlationId: 'ai-evaluation',
};

export type EvaluationPromptBuilder = (input: {
  descriptors: readonly AiCapabilityDescriptor[];
  prompt: string;
}) => Promise<readonly AiConversationMessage[]>;

/**
 * El armador real del chat lee el contexto de cada módulo a través del registro.
 * La evaluación le da ese mismo contrato con datos del escenario: el prompt es
 * el del agente, el contexto es sintético y no se toca la base.
 */
function contextOnlyRegistry({
  moduleContexts,
}: {
  moduleContexts: Readonly<Record<string, JsonObject>>;
}): AiCapabilityRegistryPort {
  const registry = {
    readContext(_ctx: AiExecutionContext, moduleSlug: string) {
      return Promise.resolve(
        moduleContexts[moduleSlug] ?? { available: false },
      );
    },
  };
  return registry as unknown as AiCapabilityRegistryPort;
}

/**
 * Arma el mensaje de sistema con `AiContextAssembler`, el mismo que usa el chat,
 * para que una regla del prompt no tenga que copiarse aquí.
 */
export function createEvaluationPromptBuilder({
  moduleContexts,
  userDefaults,
  tone,
}: {
  moduleContexts: Readonly<Record<string, JsonObject>>;
  userDefaults: JsonObject;
  tone: string;
}): EvaluationPromptBuilder {
  const assembler = new AiContextAssembler(
    contextOnlyRegistry({ moduleContexts }),
  );
  return ({ descriptors, prompt }) =>
    assembler.assemble({
      ctx: EVALUATION_EXECUTION_CONTEXT,
      descriptors,
      history: [{ role: 'user', content: prompt }],
      userDefaults,
      tone,
    });
}
