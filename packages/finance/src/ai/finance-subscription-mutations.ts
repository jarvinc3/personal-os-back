import { NotFoundException } from '@nestjs/common';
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
import type { CreateSubscriptionDto } from '../subscriptions/presentation/dto/create-subscription.dto';
import type { UpdateSubscriptionDto } from '../subscriptions/presentation/dto/update-subscription.dto';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
import { runFinanceMutation } from './finance-ai-errors';
import { financePreview, previewMoney } from './finance-ai-preview';
import { requireOwnedSubscription } from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';

const NAME_MAX_CHARS = 160;
const DOMAIN_MAX_CHARS = 160;
const NOTES_MAX_CHARS = 2000;
const MANAGE_URL_MAX_CHARS = 500;
const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const BILLING_CYCLES = [
  'WEEKLY',
  'MONTHLY',
  'QUARTERLY',
  'SEMIANNUAL',
  'YEARLY',
] as const;
const SUBSCRIPTION_STATUSES = ['ACTIVE', 'PAUSED', 'CANCELLED'] as const;
const ACTIVE = 'ACTIVE';

const SUBSCRIPTION_FIELDS = [
  'name',
  'domain',
  'amount',
  'currency',
  'billingCycle',
  'billingInterval',
  'anchorDate',
  'trialEndsAt',
  'cardId',
  'accountId',
  'categoryId',
  'reminderDaysBefore',
  'manageUrl',
  'notes',
  'status',
] as const;
type SubscriptionField = (typeof SUBSCRIPTION_FIELDS)[number];

type SubscriptionView = Awaited<ReturnType<FinanceFacade['getSubscription']>>;

const CREATE_INPUT = z
  .object({
    name: z
      .string()
      .max(NAME_MAX_CHARS)
      .describe('Nombre de la suscripción, por ejemplo Netflix.'),
    domain: z
      .string()
      .max(DOMAIN_MAX_CHARS)
      .describe('Dominio de la marca para el logo, por ejemplo netflix.com.')
      .optional(),
    amount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Importe por ciclo, mayor que cero.'),
    currency: z.string().regex(CURRENCY_PATTERN).optional(),
    billingCycle: z
      .enum(BILLING_CYCLES)
      .describe('WEEKLY, MONTHLY, QUARTERLY, SEMIANNUAL o YEARLY.'),
    billingInterval: z.number().int().min(1).max(60).optional(),
    anchorDate: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Primer cobro (AAAA-MM-DD).'),
    trialEndsAt: z.string().regex(DATE_ONLY_PATTERN).optional(),
    cardId: z
      .string()
      .uuid()
      .describe('Tarjeta con la que se paga, de finance_card_list.')
      .optional(),
    accountId: z
      .string()
      .uuid()
      .describe('Cuenta con la que se paga, de finance_account_list.')
      .optional(),
    categoryId: z
      .string()
      .uuid()
      .describe('Categoría, de finance_category_list.')
      .optional(),
    reminderDaysBefore: z.number().int().min(0).max(30).optional(),
    manageUrl: z.string().url().max(MANAGE_URL_MAX_CHARS).optional(),
    notes: z.string().max(NOTES_MAX_CHARS).optional(),
    sourcePatternId: z
      .string()
      .uuid()
      .describe('Patrón recurrente del que nace, si lo hay.')
      .optional(),
  })
  .strict()
  .refine(
    (value) => toMoney(value.amount).greaterThan(0),
    'El importe debe ser mayor que cero',
  );

const UPDATE_INPUT = z
  .object({
    subscriptionId: z
      .string()
      .uuid()
      .describe('Suscripción a editar, de finance_subscription_list.'),
    name: z.string().max(NAME_MAX_CHARS).optional(),
    domain: z
      .string()
      .max(DOMAIN_MAX_CHARS)
      .describe('Dominio de la marca; vacío lo quita.')
      .optional(),
    amount: z.string().regex(MONEY_PATTERN).optional(),
    currency: z.string().regex(CURRENCY_PATTERN).optional(),
    billingCycle: z.enum(BILLING_CYCLES).optional(),
    billingInterval: z.number().int().min(1).max(60).optional(),
    anchorDate: z.string().regex(DATE_ONLY_PATTERN).optional(),
    trialEndsAt: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .nullable()
      .describe('Fin de la prueba; null lo quita.')
      .optional(),
    cardId: z
      .string()
      .uuid()
      .nullable()
      .describe('Tarjeta de pago; null la quita.')
      .optional(),
    accountId: z
      .string()
      .uuid()
      .nullable()
      .describe('Cuenta de pago; null la quita.')
      .optional(),
    categoryId: z
      .string()
      .uuid()
      .nullable()
      .describe('Categoría; null la quita.')
      .optional(),
    reminderDaysBefore: z.number().int().min(0).max(30).optional(),
    manageUrl: z.string().url().max(MANAGE_URL_MAX_CHARS).nullable().optional(),
    notes: z.string().max(NOTES_MAX_CHARS).nullable().optional(),
    status: z.enum(SUBSCRIPTION_STATUSES).optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.amount === undefined || toMoney(value.amount).greaterThan(0),
    'El importe debe ser mayor que cero',
  );

const SUBSCRIPTION_RESULT_PROPERTIES: Record<string, JsonObject> = {
  subscriptionId: { type: 'string' },
  name: { type: 'string' },
  domain: { type: ['string', 'null'] },
  amount: { type: 'string' },
  currency: { type: 'string' },
  billingCycle: { type: 'string' },
  billingInterval: { type: 'number' },
  anchorDate: { type: 'string' },
  nextBillingDate: { type: 'string' },
  trialEndsAt: { type: ['string', 'null'] },
  status: { type: 'string' },
  cardId: { type: ['string', 'null'] },
  accountId: { type: ['string', 'null'] },
  categoryId: { type: ['string', 'null'] },
  reminderDaysBefore: { type: 'number' },
  manageUrl: { type: ['string', 'null'] },
  notes: { type: ['string', 'null'] },
  monthlyEquivalent: { type: 'string' },
  annualEquivalent: { type: 'string' },
};

const PREVIOUS_PROPERTIES: Record<string, JsonObject> = {
  name: { type: 'string' },
  domain: { type: ['string', 'null'] },
  amount: { type: 'string' },
  currency: { type: 'string' },
  billingCycle: { type: 'string' },
  billingInterval: { type: 'number' },
  anchorDate: { type: 'string' },
  trialEndsAt: { type: ['string', 'null'] },
  cardId: { type: ['string', 'null'] },
  accountId: { type: ['string', 'null'] },
  categoryId: { type: ['string', 'null'] },
  reminderDaysBefore: { type: 'number' },
  manageUrl: { type: ['string', 'null'] },
  notes: { type: ['string', 'null'] },
  status: { type: 'string' },
};

export function subscriptionCreateDefinition({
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
    id: 'finance_subscription_create',
    moduleSlug: 'finance',
    title: 'Crear una suscripción',
    version: 1,
    description:
      'Registra una suscripción gestionada con su importe, ciclo, primer cobro y método de pago. Se deshace cancelándola; deja de contar como gasto activo.',
    input: financeActionInput(CREATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...SUBSCRIPTION_RESULT_PROPERTIES },
      required: Object.keys(SUBSCRIPTION_RESULT_PROPERTIES),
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
    validateOutput: validateSubscriptionResult,
  });
}

export function subscriptionUpdateDefinition({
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
    id: 'finance_subscription_update',
    moduleSlug: 'finance',
    title: 'Editar una suscripción',
    version: 1,
    description:
      'Cambia el nombre, el dominio, el importe, la moneda, el ciclo, el primer cobro, la prueba, el método de pago, la categoría, el aviso, el enlace, las notas o el estado de una suscripción propia. Se deshace devolviendo los valores anteriores, si nadie los cambió después.',
    input: financeActionInput(UPDATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        ...SUBSCRIPTION_RESULT_PROPERTIES,
        changed: { type: 'array', items: { type: 'string' } },
        previous: {
          type: 'object',
          properties: { ...PREVIOUS_PROPERTIES },
          required: Object.keys(PREVIOUS_PROPERTIES),
          additionalProperties: false,
        },
      },
      required: [
        ...Object.keys(SUBSCRIPTION_RESULT_PROPERTIES),
        'changed',
        'previous',
      ],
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
      const output = validateSubscriptionResult(value);
      if (!Array.isArray(output.changed) || !asObject(output.previous)) {
        throw new Error('Finance subscription update output is invalid');
      }
      return output;
    },
  });
}

function validateSubscriptionResult(value: unknown): JsonObject {
  const output = asObject(value);
  if (
    !output ||
    typeof output.subscriptionId !== 'string' ||
    typeof output.name !== 'string'
  ) {
    throw new Error('Finance subscription output is invalid');
  }
  return output;
}

function subscriptionResult(subscription: SubscriptionView): JsonObject {
  return {
    subscriptionId: subscription.id,
    name: subscription.name,
    domain: subscription.domain,
    amount: moneyText(subscription.amount),
    currency: subscription.currency,
    billingCycle: subscription.billingCycle,
    billingInterval: subscription.billingInterval,
    anchorDate: subscription.anchorDate,
    nextBillingDate: subscription.nextBillingDate,
    trialEndsAt: subscription.trialEndsAt,
    status: subscription.status,
    cardId: subscription.cardId,
    accountId: subscription.accountId,
    categoryId: subscription.categoryId,
    reminderDaysBefore: subscription.reminderDaysBefore,
    manageUrl: subscription.manageUrl,
    notes: subscription.notes,
    monthlyEquivalent: moneyText(subscription.monthlyEquivalent),
    annualEquivalent: moneyText(subscription.annualEquivalent),
  };
}

function createSubscriptionCommand(
  input: z.infer<typeof CREATE_INPUT>,
): CreateSubscriptionDto {
  return {
    name: input.name,
    amount: toMoney(input.amount).toNumber(),
    billingCycle: input.billingCycle,
    anchorDate: input.anchorDate,
    ...(input.domain !== undefined ? { domain: input.domain } : {}),
    ...(input.currency ? { currency: input.currency } : {}),
    ...(input.billingInterval !== undefined
      ? { billingInterval: input.billingInterval }
      : {}),
    ...(input.trialEndsAt ? { trialEndsAt: input.trialEndsAt } : {}),
    ...(input.cardId ? { cardId: input.cardId } : {}),
    ...(input.accountId ? { accountId: input.accountId } : {}),
    ...(input.categoryId ? { categoryId: input.categoryId } : {}),
    ...(input.reminderDaysBefore !== undefined
      ? { reminderDaysBefore: input.reminderDaysBefore }
      : {}),
    ...(input.manageUrl ? { manageUrl: input.manageUrl } : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    ...(input.sourcePatternId
      ? { sourcePatternId: input.sourcePatternId }
      : {}),
  };
}

export async function executeSubscriptionCreate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = CREATE_INPUT.parse(args);
  const created = await runFinanceMutation({
    notFoundCode: 'SUBSCRIPTION_NOT_FOUND',
    run: () =>
      facade.createSubscription(userId, createSubscriptionCommand(input)),
  });
  return subscriptionResult(created);
}

export function previewSubscriptionCreate({
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = CREATE_INPUT.parse(args);
  return Promise.resolve(
    financePreview({
      summary: `Se crea la suscripción ${input.name} por ${previewMoney(input.amount, input.currency ?? 'DOP')} ${input.billingCycle.toLowerCase()}`,
      total: 1,
      examples: [
        {
          label: input.name,
          detail: `Primer cobro ${input.anchorDate}`,
        },
      ],
      warnings: [],
    }),
  );
}

function createdSubscriptionId(input: AiActionUndoInput): string {
  const subscriptionId =
    input.appliedResult?.subscriptionId ?? input.payload.subscriptionId;
  if (typeof subscriptionId === 'string' && subscriptionId) {
    return subscriptionId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no subscriptionId',
    {},
  );
}

async function findSubscription({
  facade,
  userId,
  subscriptionId,
}: {
  facade: FinanceFacade;
  userId: string;
  subscriptionId: string;
}): Promise<SubscriptionView | null> {
  return facade
    .getSubscription(userId, subscriptionId)
    .catch((error: unknown) => {
      if (error instanceof NotFoundException) {
        return null;
      }
      throw error;
    });
}

export function subscriptionCreateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const subscription = await findSubscription({
      facade,
      userId: ctx.userId,
      subscriptionId: createdSubscriptionId(input),
    });
    if (!subscription) {
      return 'UNDO_TARGET_MISSING';
    }
    return subscription.status === ACTIVE ? null : 'UNDO_TARGET_CHANGED';
  };
}

export function subscriptionCreateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const subscriptionId = createdSubscriptionId(input);
    const cancelled = await runFinanceMutation({
      notFoundCode: 'SUBSCRIPTION_NOT_FOUND',
      run: () => facade.cancelSubscription(ctx.userId, subscriptionId),
    });
    return {
      subscriptionId,
      status: cancelled.status,
      cancelled: true,
    };
  };
}

function changedSubscriptionFields(
  input: z.infer<typeof UPDATE_INPUT>,
): SubscriptionField[] {
  return SUBSCRIPTION_FIELDS.filter((field) => input[field] !== undefined);
}

function previousSubscriptionValues(
  subscription: SubscriptionView,
): JsonObject {
  return {
    name: subscription.name,
    domain: subscription.domain,
    amount: moneyText(subscription.amount),
    currency: subscription.currency,
    billingCycle: subscription.billingCycle,
    billingInterval: subscription.billingInterval,
    anchorDate: subscription.anchorDate,
    trialEndsAt: subscription.trialEndsAt,
    cardId: subscription.cardId,
    accountId: subscription.accountId,
    categoryId: subscription.categoryId,
    reminderDaysBefore: subscription.reminderDaysBefore,
    manageUrl: subscription.manageUrl,
    notes: subscription.notes,
    status: subscription.status,
  };
}

function updateSubscriptionCommand(
  input: z.infer<typeof UPDATE_INPUT>,
  changed: readonly SubscriptionField[],
): UpdateSubscriptionDto {
  const command: UpdateSubscriptionDto = {};
  for (const field of changed) {
    if (field === 'amount') {
      command.amount = toMoney(input.amount ?? '0').toNumber();
      continue;
    }
    command[field] = input[field] as never;
  }
  return command;
}

export async function executeSubscriptionUpdate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPDATE_INPUT.parse(args);
  const current = await requireOwnedSubscription({
    facade,
    userId,
    subscriptionId: input.subscriptionId,
  });
  const changed = changedSubscriptionFields(input);
  const updated = await runFinanceMutation({
    notFoundCode: 'SUBSCRIPTION_NOT_FOUND',
    run: () =>
      facade.updateSubscription(
        userId,
        input.subscriptionId,
        updateSubscriptionCommand(input, changed),
      ),
  });
  return {
    ...subscriptionResult(updated),
    changed: [...changed],
    previous: previousSubscriptionValues(current),
  };
}

function subscriptionUpdateDetail({
  input,
  current,
}: {
  input: z.infer<typeof UPDATE_INPUT>;
  current: SubscriptionView;
}): string | null {
  if (input.amount !== undefined) {
    return `Importe ${moneyText(current.amount)} → ${input.amount}`;
  }
  if (input.status !== undefined) {
    return `Estado ${current.status} → ${input.status}`;
  }
  return null;
}

export async function previewSubscriptionUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = UPDATE_INPUT.parse(args);
  const current = await requireOwnedSubscription({
    facade,
    userId: ctx.userId,
    subscriptionId: input.subscriptionId,
  });
  const changed = changedSubscriptionFields(input);
  const detail = subscriptionUpdateDetail({ input, current });
  return financePreview({
    summary:
      changed.length > 0
        ? `Se actualiza la suscripción ${current.name}: ${changed.join(', ')}`
        : `Se revisa la suscripción ${current.name} sin cambios`,
    total: 1,
    examples: [
      {
        label: current.name,
        ...(detail ? { detail } : {}),
      },
    ],
    warnings: [],
  });
}

function storedSubscriptionUpdate(input: AiActionUndoInput): {
  subscriptionId: string;
  changed: SubscriptionField[];
  previous: Record<string, unknown> | null;
} {
  const subscriptionId = input.payload.subscriptionId;
  const applied = input.appliedResult ?? input.payload;
  const changed = applied.changed;
  if (typeof subscriptionId !== 'string' || !Array.isArray(changed)) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no subscription changes',
      {},
    );
  }
  return {
    subscriptionId,
    changed: changed.filter((field): field is SubscriptionField =>
      SUBSCRIPTION_FIELDS.includes(field as SubscriptionField),
    ),
    previous: asObject(applied.previous),
  };
}

function sameSubscriptionField(
  current: SubscriptionView,
  field: SubscriptionField,
  applied: JsonObject,
): boolean {
  if (field === 'amount') {
    return (
      typeof applied.amount === 'string' &&
      toMoney(current.amount).equals(toMoney(applied.amount))
    );
  }
  return current[field] === applied[field];
}

export function subscriptionUpdateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedSubscriptionUpdate(input);
    const current = await findSubscription({
      facade,
      userId: ctx.userId,
      subscriptionId: stored.subscriptionId,
    });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asObject(input.appliedResult) ?? {};
    const untouched = stored.changed.every((field) =>
      sameSubscriptionField(current, field, applied),
    );
    return untouched ? null : 'UNDO_TARGET_CHANGED';
  };
}

function restoreSubscriptionCommand(
  previous: Record<string, unknown>,
  changed: readonly SubscriptionField[],
): UpdateSubscriptionDto {
  const command: UpdateSubscriptionDto = {};
  for (const field of changed) {
    const value = previous[field];
    if (field === 'amount' && typeof value === 'string') {
      command.amount = toMoney(value).toNumber();
      continue;
    }
    if (field === 'domain' && value === null) {
      command.domain = '';
      continue;
    }
    command[field] = value as never;
  }
  return command;
}

export function subscriptionUpdateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedSubscriptionUpdate(input);
    if (!stored.previous) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        'The stored action has no previous subscription values',
        {},
      );
    }
    await runFinanceMutation({
      notFoundCode: 'SUBSCRIPTION_NOT_FOUND',
      run: () =>
        facade.updateSubscription(
          ctx.userId,
          stored.subscriptionId,
          restoreSubscriptionCommand(stored.previous ?? {}, stored.changed),
        ),
    });
    return {
      subscriptionId: stored.subscriptionId,
      restored: [...stored.changed],
    };
  };
}
