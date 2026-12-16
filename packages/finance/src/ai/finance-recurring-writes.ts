import {
  AiCapabilityError,
  defineAiAction,
  type AiActionHandler,
  type AiActionPreview,
  type AiActionPreviewHandler,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import type { CreateRecurringDto } from '../recurring/presentation/dto/create-recurring.dto';
import type { UpdateRecurringDto } from '../recurring/presentation/dto/update-recurring.dto';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
import { runFinanceMutation } from './finance-ai-errors';
import { financePreview, previewMoney } from './finance-ai-preview';
import {
  requireOwnedCategory,
  requireOwnedMerchant,
} from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const MERCHANT_MAX_CHARS = 160;
const PERIODICITIES = [7, 14, 30, 365] as const;
const RECURRING_KINDS = ['SUBSCRIPTION', 'BILL', 'INCOME', 'OTHER'] as const;
const RECURRING_STATUSES = ['SUGGESTED', 'CONFIRMED', 'DISMISSED'] as const;
const CONFIRMED = 'CONFIRMED';
const DISMISSED = 'DISMISSED';

const RECURRING_FIELDS = [
  'merchant',
  'categoryId',
  'avgAmount',
  'currency',
  'frequency',
  'nextExpectedDate',
  'kind',
  'amountTolerancePct',
  'status',
] as const;
type RecurringField = (typeof RECURRING_FIELDS)[number];

type PatternView = NonNullable<
  Awaited<ReturnType<FinanceFacade['getRecurringPattern']>>
>;

const FREQUENCY_INPUT = z.union([
  z.literal(7),
  z.literal(14),
  z.literal(30),
  z.literal(365),
]);

const CREATE_INPUT = z
  .object({
    merchant: z
      .string()
      .max(MERCHANT_MAX_CHARS)
      .describe('Texto del comercio, tal como aparece en los movimientos.')
      .optional(),
    merchantId: z
      .string()
      .uuid()
      .describe('Comercio, de finance_merchant_list.')
      .optional(),
    categoryId: z
      .string()
      .uuid()
      .describe('Categoría, de finance_category_list.')
      .optional(),
    avgAmount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Importe medio del cargo, mayor que cero.'),
    currency: z.string().regex(CURRENCY_PATTERN).optional(),
    frequency: FREQUENCY_INPUT.describe(
      'Cada cuántos días se repite: 7, 14, 30 o 365.',
    ),
    nextExpectedDate: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Próximo cargo esperado (AAAA-MM-DD).'),
    kind: z
      .enum(RECURRING_KINDS)
      .describe('SUBSCRIPTION, BILL, INCOME u OTHER.')
      .optional(),
  })
  .strict()
  .refine(
    (value) => Boolean(value.merchant?.trim()) || Boolean(value.merchantId),
    'Indica merchant o merchantId',
  )
  .refine(
    (value) => toMoney(value.avgAmount).greaterThan(0),
    'El importe debe ser mayor que cero',
  );

const UPDATE_INPUT = z
  .object({
    patternId: z
      .string()
      .uuid()
      .describe('Patrón recurrente, de finance_recurring_list.'),
    status: z
      .enum(RECURRING_STATUSES)
      .describe('CONFIRMED confirma el patrón; DISMISSED lo descarta.')
      .optional(),
    merchant: z.string().max(MERCHANT_MAX_CHARS).optional(),
    categoryId: z
      .string()
      .uuid()
      .nullable()
      .describe('Categoría nueva; null la quita.')
      .optional(),
    avgAmount: z.string().regex(MONEY_PATTERN).optional(),
    currency: z.string().regex(CURRENCY_PATTERN).optional(),
    frequency: FREQUENCY_INPUT.optional(),
    nextExpectedDate: z.string().regex(DATE_ONLY_PATTERN).optional(),
    kind: z.enum(RECURRING_KINDS).optional(),
    amountTolerancePct: z.number().min(0).max(100).optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.avgAmount === undefined || toMoney(value.avgAmount).greaterThan(0),
    'El importe debe ser mayor que cero',
  );

const PATTERN_PROPERTIES: Record<string, JsonObject> = {
  patternId: { type: 'string' },
  merchantId: { type: ['string', 'null'] },
  merchant: { type: 'string' },
  merchantName: { type: 'string' },
  categoryId: { type: ['string', 'null'] },
  avgAmount: { type: 'string' },
  currency: { type: 'string' },
  frequency: { type: 'number' },
  nextExpectedDate: { type: 'string' },
  status: { type: 'string' },
  kind: { type: 'string' },
  monthlyEquivalent: { type: 'string' },
  annualEquivalent: { type: 'string' },
  daysUntil: { type: 'number' },
};

const PREVIOUS_PROPERTIES: Record<string, JsonObject> = {
  merchant: { type: 'string' },
  categoryId: { type: ['string', 'null'] },
  avgAmount: { type: 'string' },
  currency: { type: 'string' },
  frequency: { type: 'number' },
  nextExpectedDate: { type: 'string' },
  kind: { type: 'string' },
  amountTolerancePct: { type: 'number' },
  status: { type: 'string' },
};

export function recurringCreateDefinition({
  handler,
  preview,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  preview: AiActionPreviewHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_recurring_create',
    moduleSlug: 'finance',
    title: 'Crear un pago recurrente',
    version: 1,
    description:
      'Crea a mano un patrón recurrente confirmado con su comercio, importe, cada cuántos días se repite y el próximo cargo. Se deshace descartándolo.',
    input: financeActionInput(CREATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...PATTERN_PROPERTIES },
      required: Object.keys(PATTERN_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    preview,
    undo,
    undoCheck,
    validateOutput: validatePatternView,
  });
}

export function recurringUpdateDefinition({
  handler,
  preview,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  preview: AiActionPreviewHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_recurring_update',
    moduleSlug: 'finance',
    title: 'Editar un pago recurrente',
    version: 1,
    description:
      'Confirma, descarta o cambia un patrón recurrente propio: comercio, categoría, importe, moneda, frecuencia, próximo cargo, tipo o tolerancia. Se deshace devolviendo los valores anteriores, si nadie los cambió después.',
    input: financeActionInput(UPDATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        ...PATTERN_PROPERTIES,
        changed: { type: 'array', items: { type: 'string' } },
        previous: {
          type: 'object',
          properties: { ...PREVIOUS_PROPERTIES },
          required: Object.keys(PREVIOUS_PROPERTIES),
          additionalProperties: false,
        },
      },
      required: [...Object.keys(PATTERN_PROPERTIES), 'changed', 'previous'],
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    preview,
    undo,
    undoCheck,
    validateOutput(value) {
      const output = validatePatternView(value);
      if (!Array.isArray(output.changed) || !asObject(output.previous)) {
        throw new Error('Finance recurring update output is invalid');
      }
      return output;
    },
  });
}

function validatePatternView(value: unknown): JsonObject {
  const output = asObject(value);
  if (
    !output ||
    typeof output.patternId !== 'string' ||
    typeof output.merchantName !== 'string'
  ) {
    throw new Error('Finance recurring pattern output is invalid');
  }
  return output;
}

function patternResult(pattern: PatternView): JsonObject {
  return {
    patternId: pattern.id,
    merchantId: pattern.merchantId,
    merchant: pattern.merchant,
    merchantName: pattern.merchantName,
    categoryId: pattern.categoryId,
    avgAmount: moneyText(pattern.avgAmount),
    currency: pattern.currency,
    frequency: pattern.frequency,
    nextExpectedDate: pattern.nextExpectedDate,
    status: pattern.status,
    kind: pattern.kind,
    amountTolerancePct: pattern.amountTolerancePct,
    monthlyEquivalent: moneyText(pattern.monthlyEquivalent),
    annualEquivalent: moneyText(pattern.annualEquivalent),
    daysUntil: pattern.daysUntil,
  };
}

async function assertRecurringTargets({
  facade,
  userId,
  input,
}: {
  facade: FinanceFacade;
  userId: string;
  input: { merchantId?: string; categoryId?: string | null };
}): Promise<void> {
  if (input.merchantId) {
    await requireOwnedMerchant({
      facade,
      userId,
      merchantId: input.merchantId,
    });
  }
  if (input.categoryId) {
    await requireOwnedCategory({
      facade,
      userId,
      categoryId: input.categoryId,
    });
  }
}

function createRecurringCommand(
  input: z.infer<typeof CREATE_INPUT>,
): CreateRecurringDto {
  return {
    avgAmount: toMoney(input.avgAmount).toNumber(),
    frequency: input.frequency,
    nextExpectedDate: input.nextExpectedDate,
    ...(input.merchant ? { merchant: input.merchant } : {}),
    ...(input.merchantId ? { merchantId: input.merchantId } : {}),
    ...(input.categoryId ? { categoryId: input.categoryId } : {}),
    ...(input.currency ? { currency: input.currency } : {}),
    ...(input.kind ? { kind: input.kind } : {}),
  };
}

export async function executeRecurringCreate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = CREATE_INPUT.parse(args);
  await assertRecurringTargets({ facade, userId, input });
  const created = await runFinanceMutation({
    notFoundCode: 'MERCHANT_NOT_FOUND',
    run: () => facade.createRecurring(userId, createRecurringCommand(input)),
  });
  return patternResult(created);
}

export async function previewRecurringCreate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = CREATE_INPUT.parse(args);
  await assertRecurringTargets({ facade, userId: ctx.userId, input });
  return financePreview({
    summary: `Se crea el cargo recurrente de ${input.merchant ?? input.merchantId ?? 'comercio'} por ${previewMoney(input.avgAmount, input.currency ?? 'DOP')} cada ${input.frequency} días`,
    total: 1,
    examples: [
      {
        label: input.merchant ?? 'Comercio',
        detail: `Próximo cargo ${input.nextExpectedDate}`,
      },
    ],
    warnings: [],
  });
}

function createdPatternId(input: AiActionUndoInput): string {
  const patternId = input.appliedResult?.patternId ?? input.payload.patternId;
  if (typeof patternId === 'string' && patternId) {
    return patternId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no patternId',
    {},
  );
}

async function findPattern({
  facade,
  userId,
  patternId,
}: {
  facade: FinanceFacade;
  userId: string;
  patternId: string;
}): Promise<PatternView | null> {
  return facade.getRecurringPattern(userId, patternId);
}

/** Deshacer crear procede mientras el patrón siga confirmado. */
export function recurringCreateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const pattern = await findPattern({
      facade,
      userId: ctx.userId,
      patternId: createdPatternId(input),
    });
    if (!pattern) {
      return 'UNDO_TARGET_MISSING';
    }
    return pattern.status === CONFIRMED ? null : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa de crear: el patrón queda descartado y deja de proponerse. */
export function recurringCreateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const patternId = createdPatternId(input);
    const updated = await runFinanceMutation({
      notFoundCode: 'MERCHANT_NOT_FOUND',
      run: () =>
        facade.updateRecurring(ctx.userId, patternId, { status: DISMISSED }),
    });
    return { patternId, status: updated.status, dismissed: true };
  };
}

function changedRecurringFields(
  input: z.infer<typeof UPDATE_INPUT>,
): RecurringField[] {
  return RECURRING_FIELDS.filter((field) => input[field] !== undefined);
}

function previousRecurringValues(pattern: PatternView): JsonObject {
  return {
    merchant: pattern.merchant,
    categoryId: pattern.categoryId,
    avgAmount: moneyText(pattern.avgAmount),
    currency: pattern.currency,
    frequency: pattern.frequency,
    nextExpectedDate: pattern.nextExpectedDate,
    kind: pattern.kind,
    amountTolerancePct: pattern.amountTolerancePct,
    status: pattern.status,
  };
}

function updateRecurringCommand(
  input: z.infer<typeof UPDATE_INPUT>,
  changed: readonly RecurringField[],
): UpdateRecurringDto {
  const command: UpdateRecurringDto = {};
  for (const field of changed) {
    if (field === 'avgAmount') {
      command.avgAmount = toMoney(input.avgAmount ?? '0').toNumber();
      continue;
    }
    command[field] = input[field] as never;
  }
  return command;
}

export async function executeRecurringUpdate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPDATE_INPUT.parse(args);
  const current = await requireOwnedPattern({
    facade,
    userId,
    patternId: input.patternId,
  });
  await assertRecurringTargets({ facade, userId, input });
  const changed = changedRecurringFields(input);
  const updated = await runFinanceMutation({
    notFoundCode: 'MERCHANT_NOT_FOUND',
    run: () =>
      facade.updateRecurring(
        userId,
        input.patternId,
        updateRecurringCommand(input, changed),
      ),
  });
  return {
    ...patternResult(updated),
    changed: [...changed],
    previous: previousRecurringValues(current),
  };
}

async function requireOwnedPattern({
  facade,
  userId,
  patternId,
}: {
  facade: FinanceFacade;
  userId: string;
  patternId: string;
}): Promise<PatternView> {
  const pattern = await findPattern({ facade, userId, patternId });
  if (!pattern) {
    throw new AiCapabilityError(
      'MERCHANT_NOT_FOUND',
      `Recurring pattern ${patternId} was not found`,
      { patternId },
    );
  }
  return pattern;
}

function recurringUpdateDetail({
  input,
  pattern,
}: {
  input: z.infer<typeof UPDATE_INPUT>;
  pattern: PatternView;
}): string | null {
  if (input.status === CONFIRMED) {
    return 'Se confirma el patrón';
  }
  if (input.status === DISMISSED) {
    return 'Se descarta el patrón';
  }
  if (input.avgAmount !== undefined) {
    return `Importe ${moneyText(pattern.avgAmount)} → ${input.avgAmount}`;
  }
  return null;
}

export async function previewRecurringUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = UPDATE_INPUT.parse(args);
  const pattern = await requireOwnedPattern({
    facade,
    userId: ctx.userId,
    patternId: input.patternId,
  });
  const changed = changedRecurringFields(input);
  const detail = recurringUpdateDetail({ input, pattern });
  return financePreview({
    summary:
      changed.length > 0
        ? `Se actualiza el cargo recurrente de ${pattern.merchantName}: ${changed.join(', ')}`
        : `Se revisa el cargo recurrente de ${pattern.merchantName} sin cambios`,
    total: 1,
    examples: [
      {
        label: pattern.merchantName,
        ...(detail ? { detail } : {}),
      },
    ],
    warnings: [],
  });
}

function storedRecurringUpdate(input: AiActionUndoInput): {
  patternId: string;
  changed: RecurringField[];
  previous: Record<string, unknown> | null;
} {
  const patternId = input.payload.patternId;
  const applied = input.appliedResult ?? input.payload;
  const changed = applied.changed;
  if (typeof patternId !== 'string' || !Array.isArray(changed)) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no recurring changes',
      {},
    );
  }
  return {
    patternId,
    changed: changed.filter((field): field is RecurringField =>
      RECURRING_FIELDS.includes(field as RecurringField),
    ),
    previous: asObject(applied.previous),
  };
}

function sameRecurringField(
  current: PatternView,
  field: RecurringField,
  applied: JsonObject,
): boolean {
  if (field === 'avgAmount') {
    return (
      typeof applied.avgAmount === 'string' &&
      toMoney(current.avgAmount).equals(toMoney(applied.avgAmount))
    );
  }
  return current[field] === applied[field];
}

export function recurringUpdateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedRecurringUpdate(input);
    const current = await findPattern({
      facade,
      userId: ctx.userId,
      patternId: stored.patternId,
    });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asObject(input.appliedResult) ?? {};
    const untouched = stored.changed.every((field) =>
      sameRecurringField(current, field, applied),
    );
    return untouched ? null : 'UNDO_TARGET_CHANGED';
  };
}

function restoreRecurringCommand(
  previous: Record<string, unknown>,
  changed: readonly RecurringField[],
): UpdateRecurringDto {
  const command: UpdateRecurringDto = {};
  for (const field of changed) {
    const value = previous[field];
    if (field === 'avgAmount' && typeof value === 'string') {
      command.avgAmount = toMoney(value).toNumber();
      continue;
    }
    command[field] = value as never;
  }
  return command;
}

export function recurringUpdateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedRecurringUpdate(input);
    if (!stored.previous) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        'The stored action has no previous recurring values',
        {},
      );
    }
    await runFinanceMutation({
      notFoundCode: 'MERCHANT_NOT_FOUND',
      run: () =>
        facade.updateRecurring(
          ctx.userId,
          stored.patternId,
          restoreRecurringCommand(stored.previous ?? {}, stored.changed),
        ),
    });
    return { patternId: stored.patternId, restored: [...stored.changed] };
  };
}

/** Los valores de periodicidad que acepta la ruta REST. */
export const RECURRING_PERIODICITY_VALUES = PERIODICITIES;
