import type {
  AiActionConfirmation,
  AiActionHandler,
  AiActionReversibility,
  AiActionUndoCheck,
  AiActionUndoCheckBatch,
  AiActionUndoHandler,
  AiCapabilityDefinition,
} from './ai-capabilities';
import type { AiActionPolicy } from './ai-conversation';
import type { JsonObject, JsonValue } from './primitives';

/**
 * Entrada de una acción: el esquema JSON que ve el modelo y el validador salen
 * del mismo esquema del dominio, así que no pueden divergir.
 */
export type AiActionInput = {
  jsonSchema: JsonObject;
  parse(value: unknown): JsonObject;
};

export type AiActionSpec = {
  id: string;
  moduleSlug: string;
  /** Título en español que ve el dueño de la cuenta. */
  title: string;
  description: string;
  version?: number;
  effect: 'READ' | 'WRITE';
  actionPolicy?: AiActionPolicy;
  reversibility?: AiActionReversibility;
  confirmation?: AiActionConfirmation;
  input: AiActionInput;
  outputSchema: JsonObject;
  validateOutput?: (value: unknown) => JsonValue;
  handler: AiActionHandler;
  /**
   * `false` en una acción reversible que no ofrece deshacer porque su inversa
   * no devuelve el estado anterior. El resto de acciones reversibles lo omite.
   */
  undoOffered?: boolean;
  /**
   * Cómo se deshace y cómo se comprueba que el registro sigue intacto. Las dos
   * son obligatorias en una acción reversible: el historial y el deshacer leen
   * la misma definición, así que no pueden divergir.
   */
  undo?: AiActionUndoHandler;
  undoCheck?: AiActionUndoCheck;
  /** La misma comprobación para una página; solo cambia cuántas lecturas hace. */
  undoCheckBatch?: AiActionUndoCheckBatch;
};

/**
 * Declara una acción una sola vez. El registro usa este `handler` y el mismo
 * esquema valida la llamada del agente y la confirmación por REST.
 */
export function defineAiAction(spec: AiActionSpec): AiCapabilityDefinition {
  const { input, validateOutput, version, ...action } = spec;

  return {
    ...action,
    version: version ?? 1,
    inputSchema: input.jsonSchema,
    validateInput: (value: unknown) => input.parse(value),
    validateOutput: validateOutput ?? ((value: unknown) => value as JsonValue),
  };
}
