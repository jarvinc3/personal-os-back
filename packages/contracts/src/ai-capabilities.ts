import type { AiActionPolicy } from './ai-conversation';
import type { JsonObject, JsonValue } from './primitives';

export const AI_CAPABILITY_REGISTRY = Symbol.for(
  'personal-os.contracts.ai-capability-registry',
);
export const AI_CAPABILITY_PROVIDERS = Symbol.for(
  'personal-os.contracts.ai-capability-providers',
);

export interface AiCapabilityDefinition {
  id: string;
  moduleSlug: string;
  version: number;
  /** Título en español de la acción, para el historial y la web. */
  title?: string;
  description: string;
  inputSchema: JsonObject;
  outputSchema: JsonObject;
  effect: 'READ' | 'WRITE';
  actionPolicy?: AiActionPolicy;
  /** Solo en escrituras migradas: si el cambio se puede revertir. */
  reversibility?: AiActionReversibility;
  /** Solo en escrituras migradas: quién decide si se pide confirmación. */
  confirmation?: AiActionConfirmation;
  validateInput(value: unknown): JsonObject;
  validateOutput(value: unknown): JsonValue;
  /**
   * Manejador de la acción declarada una sola vez. El registro lo usa cuando
   * existe; sin él, la acción sigue ejecutándose por el `execute` del proveedor
   * como antes de migrarla.
   */
  handler?: AiActionHandler;
}

/** Si una escritura aplicada puede volver al valor que tenía. */
export const AI_ACTION_REVERSIBILITIES = [
  'REVERSIBLE',
  'IRREVERSIBLE',
] as const;
export type AiActionReversibility = (typeof AI_ACTION_REVERSIBILITIES)[number];

/**
 * Quién decide la confirmación de una escritura: la preferencia del usuario o
 * la propia acción, que siempre la pide (irreversible o mueve saldo).
 */
export const AI_ACTION_CONFIRMATIONS = ['USER_PREFERENCE', 'ALWAYS'] as const;
export type AiActionConfirmation = (typeof AI_ACTION_CONFIRMATIONS)[number];

export type AiActionHandler = (
  ctx: AiExecutionContext,
  args: JsonObject,
) => Promise<JsonValue>;
export interface AiExecutionContext {
  // Set by the host from verified auth/signal ownership, never from tool args.
  userId: string;
  invocationId: string;
  correlationId: string;
  authorization?: {
    actionId: string;
    capabilityId: string;
    argumentDigest: string;
    policyVersion: string;
    decision: Exclude<AiActionPolicy, 'FORBIDDEN'>;
  };
}
export interface AiCapabilityProvider {
  readonly moduleSlug: string;
  describe(): readonly AiCapabilityDefinition[];
  isAvailable?(ctx: AiExecutionContext): boolean | Promise<boolean>;
  execute(
    ctx: AiExecutionContext,
    capabilityId: string,
    args: unknown,
  ): Promise<JsonValue>;
  resolveEntity?(
    ctx: AiExecutionContext,
    ref: { type: string; id: string },
  ): Promise<JsonValue | null>;
  readContext?(ctx: AiExecutionContext): Promise<JsonObject>;
}

export type AiCapabilityDescriptor = Omit<
  AiCapabilityDefinition,
  'validateInput' | 'validateOutput' | 'handler'
>;

/**
 * Códigos de rechazo propios de una capacidad de dominio. Llegan al resultado
 * de la acción (`result.error`) para que el cliente sepa qué pasó sin leer logs.
 */
export type AiDomainErrorCode =
  'BUDGET_NOT_FOUND' | 'BUDGET_CURRENCY_MISMATCH' | 'BUDGET_LIMIT_CHANGED';

export type AiCapabilityErrorCode =
  | 'CAPABILITY_CONFLICT'
  | 'CAPABILITY_NOT_FOUND'
  | 'CAPABILITY_UNAVAILABLE'
  | 'CAPABILITY_INVALID_ARGUMENTS'
  | 'CAPABILITY_INVALID_OUTPUT'
  | 'CAPABILITY_EXECUTION_FAILED'
  | 'CAPABILITY_CONTEXT_UNAVAILABLE'
  | 'CAPABILITY_INVALID_DEFINITION'
  | 'CAPABILITY_MUTATION_POLICY_REQUIRED'
  | AiDomainErrorCode;

export class AiCapabilityError extends Error {
  constructor(
    readonly code: AiCapabilityErrorCode,
    message: string,
    readonly details?: Readonly<Record<string, unknown>>,
  ) {
    super(message);
    this.name = 'AiCapabilityError';
  }
}

export interface AiCapabilityRegistryPort {
  register(provider: AiCapabilityProvider): void;
  discover(moduleSlug?: string): readonly AiCapabilityDescriptor[];
  execute(
    ctx: AiExecutionContext,
    capabilityId: string,
    args: unknown,
  ): Promise<JsonValue>;
  validateInput(capabilityId: string, args: unknown): JsonObject;
  readContext(ctx: AiExecutionContext, moduleSlug: string): Promise<JsonObject>;
  resolveEntity?(
    ctx: AiExecutionContext,
    ref: { type: string; id: string },
  ): Promise<JsonValue | null>;
}
