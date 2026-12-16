import { AiCapabilityError } from './ai-capabilities';
import {
  AI_ACTION_PREVIEW_EXAMPLE_LIMIT,
  type AiActionConfirmation,
  type AiActionEmailOriginResolver,
  type AiActionHandler,
  type AiActionPreview,
  type AiActionPreviewExample,
  type AiActionPreviewHandler,
  type AiActionPlanner,
  type AiActionReversibility,
  type AiActionUndoCheck,
  type AiActionUndoCheckBatch,
  type AiActionUndoHandler,
  type AiCapabilityDefinition,
  type AiExecutionContext,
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
  /** Lo que la acción va a afectar; obligatorio en las acciones masivas. */
  preview?: AiActionPreviewHandler;
  /** Pasos de una propuesta que toca más de un módulo. */
  plan?: AiActionPlanner;
  /** Correo del que nace la acción cuando se propone desde el chat. */
  emailOrigin?: AiActionEmailOriginResolver;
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

/**
 * Ejecuta una capacidad declarada por su id, con la misma validación que el
 * registry: el proveedor la usa para quien llame al proveedor directamente.
 */
/**
 * Lee una vista previa y rechaza la que no publica el total, los ejemplos
 * acotados o un aviso legible. El registro la usa al proponer: una vista previa
 * mal armada no llega al usuario.
 */
export function readAiActionPreview(value: unknown): AiActionPreview {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_PREVIEW',
      'The action preview must be an object',
      {},
    );
  }
  const preview = value as Record<string, unknown>;
  return {
    summary: textOrFail(preview.summary, 'summary'),
    total: totalOrFail(preview.total),
    examples: readExamples(preview.examples),
    warnings: readTextList(preview.warnings),
  };
}

function invalidPreview(field: string): AiCapabilityError {
  return new AiCapabilityError(
    'CAPABILITY_INVALID_PREVIEW',
    `The action preview has an invalid ${field}`,
    { field },
  );
}

function textOrFail(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw invalidPreview(field);
  }
  return value.trim();
}

function totalOrFail(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw invalidPreview('total');
  }
  return value;
}

function readExamples(value: unknown): readonly AiActionPreviewExample[] {
  if (!Array.isArray(value) || value.length > AI_ACTION_PREVIEW_EXAMPLE_LIMIT) {
    throw invalidPreview('examples');
  }
  return value.map((entry: unknown) => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      throw invalidPreview('examples');
    }
    const example = entry as Record<string, unknown>;
    const label = textOrFail(example.label, 'examples');
    return example.detail === undefined
      ? { label }
      : { label, detail: textOrFail(example.detail, 'examples') };
  });
}

function readTextList(value: unknown): readonly string[] {
  if (!Array.isArray(value)) {
    throw invalidPreview('warnings');
  }
  return value.map((entry: unknown) => textOrFail(entry, 'warnings'));
}

export async function executeDeclaredCapability({
  definitions,
  ctx,
  capabilityId,
  args,
}: {
  definitions: readonly AiCapabilityDefinition[];
  ctx: AiExecutionContext;
  capabilityId: string;
  args: unknown;
}): Promise<JsonObject> {
  const definition = definitions.find(
    (candidate) => candidate.id === capabilityId,
  );
  if (!definition?.handler) {
    throw new AiCapabilityError(
      'CAPABILITY_NOT_FOUND',
      `Unknown capability ${capabilityId}`,
      { capabilityId },
    );
  }
  const output = await definition.handler(ctx, definition.validateInput(args));
  if (output === null || typeof output !== 'object' || Array.isArray(output)) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_OUTPUT',
      `Capability ${capabilityId} must return an object`,
      { capabilityId },
    );
  }
  return output;
}
