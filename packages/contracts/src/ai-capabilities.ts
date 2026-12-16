import type { AiActionPolicy } from './ai-conversation';
import type { JsonObject, JsonValue } from './primitives';

export const AI_CAPABILITY_REGISTRY = Symbol.for(
  'personal-os.contracts.ai-capability-registry',
);
export const AI_CAPABILITY_PROVIDERS = Symbol.for(
  'personal-os.contracts.ai-capability-providers',
);

/**
 * Alcance de las capacidades que pertenecen a la cuenta y no a un módulo de
 * features: perfil, inicio de semana, módulos y notificaciones. No tienen fila
 * en `modules`, así que el alcance de herramientas las trata como activas.
 */
export const ACCOUNT_SCOPE_MODULE_SLUG = 'account';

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
  /**
   * Una acción reversible cuya inversa no se ofrece en el historial. Solo
   * cuando deshacer no devuelve el estado anterior; si está en `false`, la
   * acción no declara `undo`.
   */
  undoOffered?: boolean;
  /** Inversa de la acción; obligatoria si se declara reversible. */
  undo?: AiActionUndoHandler;
  /** Si el registro tocado sigue intacto; obligatoria si se declara reversible. */
  undoCheck?: AiActionUndoCheck;
  /** La misma comprobación para una página de acciones de esta capacidad. */
  undoCheckBatch?: AiActionUndoCheckBatch;
  /**
   * Lo que la acción va a afectar, para las acciones masivas o destructivas.
   * Se calcula al proponer y se recalcula al confirmar.
   */
  preview?: AiActionPreviewHandler;
  /** Pasos de una propuesta que toca más de un módulo; ausente = una acción. */
  plan?: AiActionPlanner;
  /** Correo del que nace la acción cuando el origen de la propuesta es el chat. */
  emailOrigin?: AiActionEmailOriginResolver;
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

/** Un paso que devuelve una capacidad que se propone como grupo entre módulos. */
export type AiActionPlannedStep = {
  capabilityId: string;
  arguments: JsonObject;
};

/**
 * Un plan de pasos para una capacidad que toca más de un módulo. Devolver
 * `null` conserva la propuesta de una sola acción.
 */
export type AiActionPlanner = (
  ctx: AiExecutionContext,
  args: JsonObject,
) => Promise<readonly AiActionPlannedStep[] | null>;

/**
 * Busca el correo del que nace una acción cuando el origen de la propuesta no
 * es el mensaje: el back lo fija con el id del mensaje o devuelve `null`.
 */
export type AiActionEmailOriginResolver = (
  ctx: AiExecutionContext,
  args: JsonObject,
) => Promise<string | null>;

/** Tope de ejemplos de una vista previa: más es una lista que nadie lee. */
export const AI_ACTION_PREVIEW_EXAMPLE_LIMIT = 10;

/** Un registro que la acción va a tocar, con su texto ya armado. */
export type AiActionPreviewExample = {
  label: string;
  detail?: string;
};

/**
 * Lo que una acción masiva o destructiva va a afectar, calculado por el back
 * antes de proponerla. La confirmación del usuario es sobre esta vista previa:
 * al confirmar se recalcula y, si cambió, la acción no se aplica.
 */
export type AiActionPreview = {
  /** Qué se toca, en una línea y en español. */
  summary: string;
  /** Cuántos registros afecta en total. */
  total: number;
  /** Los primeros registros afectados, hasta diez. */
  examples: readonly AiActionPreviewExample[];
  /** Avisos que el usuario debe leer antes de confirmar. */
  warnings: readonly string[];
};

/** Calcula lo que la acción tocaría hoy; el registry valida la forma. */
export type AiActionPreviewHandler = (
  ctx: AiExecutionContext,
  args: JsonObject,
) => Promise<AiActionPreview>;
/**
 * Opciones que un módulo ofrece para una pregunta del agente: solo el valor que
 * vuelve al elegir y su texto visible, nunca números de cuenta ni datos ajenos.
 */
export const AI_ENTITY_OPTION_TYPE = {
  ACCOUNT: 'account',
  CARD: 'card',
  CATEGORY: 'category',
  INSTITUTION: 'institution',
} as const;
export type AiEntityOptionType =
  (typeof AI_ENTITY_OPTION_TYPE)[keyof typeof AI_ENTITY_OPTION_TYPE];
export const AI_ENTITY_OPTION_TYPES = Object.values(AI_ENTITY_OPTION_TYPE);

/** Una opción que el usuario puede tocar: el valor que vuelve y su texto. */
export interface AiChoiceOption {
  value: string;
  label: string;
}

/**
 * Lo que una definición inversa necesita: lo que se propuso y lo que quedó
 * guardado al aplicarla. El `executedAt` es la referencia de la ventana.
 */
export type AiActionUndoInput = {
  payload: JsonObject;
  /** Lo que la acción guardó al aplicarse; null si no dejó resultado. */
  appliedResult: JsonObject | null;
  executedAt: Date;
};

/** Por qué el dominio ya no puede deshacer sin pisar un cambio ajeno. */
export const AI_ACTION_UNDO_BLOCKS = [
  'UNDO_TARGET_CHANGED',
  'UNDO_TARGET_MISSING',
] as const;
export type AiActionUndoBlock = (typeof AI_ACTION_UNDO_BLOCKS)[number];

/** Aplica la inversa y devuelve lo que quedó, para el registro de la acción. */
export type AiActionUndoHandler = (
  ctx: AiExecutionContext,
  input: AiActionUndoInput,
) => Promise<JsonObject>;

/**
 * Comprueba, en una lectura, que el registro que tocó la acción sigue como la
 * dejó. `null` significa que se puede deshacer; el historial lo usa para avisar
 * antes de que el usuario intente el deshacer.
 */
export type AiActionUndoCheck = (
  ctx: AiExecutionContext,
  input: AiActionUndoInput,
) => Promise<AiActionUndoBlock | null>;

/** Una fila del historial que la capacidad debe comprobar. */
export type AiActionUndoCheckItem = {
  actionId: string;
  input: AiActionUndoInput;
};

/**
 * Comprueba en una lectura todas las acciones de una misma capacidad que
 * todavía se pueden deshacer, para que el historial no consulte una vez por
 * fila. Devuelve el veredicto por `actionId`: `null` permite deshacer y una
 * fila sin veredicto se publica como `UNDO_CHECK_FAILED`.
 */
export type AiActionUndoCheckBatch = (
  ctx: AiExecutionContext,
  items: readonly AiActionUndoCheckItem[],
) => Promise<ReadonlyMap<string, AiActionUndoBlock | null>>;

export type AiActionUndoResult =
  { undone: JsonObject } | { blocked: AiActionUndoBlock };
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
    /** La acción nació de un correo: la confirmación la escaló. */
    emailDerived?: boolean;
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
  /**
   * Opciones del propio usuario para una pregunta. `null` significa que el
   * proveedor no maneja ese tipo de entidad y el registry prueba el siguiente.
   */
  listEntityOptions?(
    ctx: AiExecutionContext,
    entityType: AiEntityOptionType,
  ): Promise<readonly AiChoiceOption[] | null>;
  readContext?(ctx: AiExecutionContext): Promise<JsonObject>;
}

export type AiCapabilityDescriptor = Omit<
  AiCapabilityDefinition,
  | 'validateInput'
  | 'validateOutput'
  | 'handler'
  | 'undo'
  | 'undoCheck'
  | 'preview'
> & {
  /** La definición declara cómo deshacerla; lo irreversible queda en `false`. */
  undoable: boolean;
};

/**
 * Códigos de rechazo propios de una capacidad de dominio. Llegan al resultado
 * de la acción (`result.error`) para que el cliente sepa qué pasó sin leer logs.
 */
export type AiDomainErrorCode =
  | 'BUDGET_NOT_FOUND'
  | 'BUDGET_CURRENCY_MISMATCH'
  | 'BUDGET_LIMIT_CHANGED'
  | 'TRANSACTION_NOT_FOUND'
  | 'TRANSACTION_NOT_PENDING'
  | 'TRANSACTION_IMMUTABLE'
  | 'ACCOUNT_OR_CARD_NOT_FOUND'
  | 'CATEGORY_NOT_FOUND'
  | 'TRANSFER_NOT_FOUND'
  | 'SAVINGS_GOAL_NOT_FOUND'
  | 'SAVINGS_GOAL_ALLOCATION_NOT_FOUND'
  | 'SAVINGS_GOAL_WITHDRAWAL_EXCEEDS_AVAILABLE'
  | 'LOAN_NOT_FOUND'
  | 'LOAN_PREPAYMENT_CHANGED'
  | 'RECEIVABLE_NOT_FOUND'
  | 'RECEIVABLE_NOT_OPEN'
  | 'RECEIVABLE_EXCESS_UNRESOLVED'
  | 'SUBSCRIPTION_NOT_FOUND'
  | 'RECURRING_NOT_FOUND'
  | 'MERCHANT_NOT_FOUND'
  | 'MERCHANT_DUPLICATE_NOT_FOUND'
  | 'CARD_STATEMENT_NOT_FOUND'
  | 'CARD_BALANCE_NOT_FOUND'
  | 'USER_NOT_FOUND'
  | 'MODULE_NOT_FOUND'
  | 'MODULE_SETTINGS_REQUIRES_DEDICATED_ACTION'
  | 'NOTIFICATION_NOT_FOUND'
  | 'NOTIFICATION_BATCH_TOO_LARGE'
  | 'NOTIFICATION_NOT_CREATED'
  | 'TRANSACTION_LINKED'
  | 'TRANSACTION_LINK_INVALID'
  | 'TRANSACTION_LINK_TARGET_NOT_FOUND'
  | 'TRANSACTION_NOT_LINKED'
  | 'TRANSACTION_NOT_REVERSIBLE'
  | 'TRANSACTION_NOT_DELETABLE'
  | 'TRANSFER_NOT_REVERSIBLE'
  | 'MERCHANT_MERGE_INVALID'
  | 'TRANSACTION_MERGE_INVALID'
  | 'INSTITUTION_NOT_FOUND'
  | 'DELETION_TARGET_NOT_FOUND'
  | 'DELETION_TARGET_NOT_IN_TRASH'
  | 'RECONCILIATION_TARGET_NOT_FOUND'
  | 'RECONCILIATION_NOT_FOUND'
  | 'RECONCILIATION_NOT_LATEST'
  | 'STATEMENT_IMPORT_NOT_FOUND'
  | 'STATEMENT_IMPORT_NOT_APPLICABLE'
  | 'STATEMENT_IMPORT_LINE_NOT_FOUND'
  | 'STATEMENT_IMPORT_REQUIRES_WEB_UPLOAD'
  | 'IMPORT_REVIEW_NOT_FOUND'
  | 'IMPORT_REVIEW_NOT_RESOLVABLE'
  | 'RECEIVABLE_WRITE_OFF_INVALID'
  | 'KNOWLEDGE_DELETE_FAILED'
  | 'MEMORY_NOT_FOUND'
  | 'MEMORY_LIMIT_REACHED'
  | 'SIGNAL_NOT_FOUND'
  | 'EMAIL_MESSAGE_NOT_FOUND'
  | 'REVIEW_GROUP_NOT_FOUND'
  | 'ANALYSIS_RUN_NOT_FOUND'
  | 'VERIFICATION_BATCH_TOO_LARGE'
  | 'EMAIL_SAMPLE_IMPORT_NOT_FOUND'
  | 'EMAIL_PRODUCT_PROPOSAL_NOT_FOUND'
  | 'EMAIL_PRODUCT_PROPOSAL_CONFLICT';

/** Lo que devuelve una propuesta y su confirmación, cancelación o deshacer. */
export type AiActionOutcome =
  | 'PENDING_CONFIRMATION'
  | 'PREVIEW_CHANGED'
  | 'EXECUTED'
  | 'ALREADY_EXECUTED'
  | 'ALREADY_CLAIMED'
  | 'FORBIDDEN'
  | 'FAILED'
  | 'CANCELLED'
  | 'UNDONE'
  | 'ALREADY_UNDONE';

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
  | 'CAPABILITY_UNDO_NOT_DECLARED'
  | 'CAPABILITY_INVALID_PREVIEW'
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
  /** Si el registro tocado por una acción aplicada sigue intacto. */
  undoCheck(
    ctx: AiExecutionContext,
    capabilityId: string,
    input: AiActionUndoInput,
  ): Promise<AiActionUndoBlock | null>;
  /**
   * Pasos de una acción entre módulos; `null` cuando la capacidad propone una
   * sola acción o no declara plan.
   */
  planAction?(
    ctx: AiExecutionContext,
    capabilityId: string,
    args: unknown,
  ): Promise<readonly AiActionPlannedStep[] | null>;
  /** Correo del que nace una acción de origen chat, o `null` si no viene de uno. */
  resolveActionEmailOrigin?(
    ctx: AiExecutionContext,
    capabilityId: string,
    args: unknown,
  ): Promise<string | null>;
  /**
   * La misma comprobación para varias acciones de una capacidad. Sin
   * `undoCheckBatch` en la definición, el registro pregunta fila por fila.
   */
  undoCheckBatch(
    ctx: AiExecutionContext,
    capabilityId: string,
    items: readonly AiActionUndoCheckItem[],
  ): Promise<ReadonlyMap<string, AiActionUndoBlock | null>>;
  /** Aplica la inversa declarada, después de comprobar el registro tocado. */
  undo(
    ctx: AiExecutionContext,
    capabilityId: string,
    input: AiActionUndoInput,
  ): Promise<AiActionUndoResult>;
  /**
   * Lo que la acción tocaría con estos argumentos. `null` cuando la definición
   * no declara vista previa.
   */
  preview(
    ctx: AiExecutionContext,
    capabilityId: string,
    args: JsonObject,
  ): Promise<AiActionPreview | null>;
  readContext(ctx: AiExecutionContext, moduleSlug: string): Promise<JsonObject>;
  resolveEntity?(
    ctx: AiExecutionContext,
    ref: { type: string; id: string },
  ): Promise<JsonValue | null>;
  listEntityOptions(
    ctx: AiExecutionContext,
    entityType: AiEntityOptionType,
  ): Promise<readonly AiChoiceOption[] | null>;
}
