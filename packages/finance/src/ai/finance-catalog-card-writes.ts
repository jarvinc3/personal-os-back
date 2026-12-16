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
import type { CreateCardDto } from '../catalog/presentation/dto/create-card.dto';
import type { UpdateCardDto } from '../catalog/presentation/dto/update-card.dto';
import type { UpdateCardBalanceDto } from '../catalog/presentation/dto/update-card-balance.dto';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import {
  ALWAYS_CONFIRM,
  REVERSIBLE_WRITE_CONFIRMATION,
} from './finance-ai-confirmation';
import { runFinanceMutation } from './finance-ai-errors';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewMoney,
} from './finance-ai-preview';
import { requireOwnedAccount } from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';

const NAME_MAX_CHARS = 120;
const COLOR_MAX_CHARS = 32;
const MONEY_PATTERN = /^-?\d+(\.\d{1,2})?$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const LAST_FOUR_PATTERN = /^\d{4}$/;
const CARD_TYPES = ['CREDIT', 'DEBIT'] as const;
const CARD_NETWORKS = [
  'VISA',
  'MASTERCARD',
  'AMEX',
  'DISCOVER',
  'OTHER',
] as const;

const CARD_FIELDS = [
  'institutionId',
  'accountId',
  'name',
  'type',
  'network',
  'lastFour',
  'statementClosingDay',
  'paymentDueDay',
  'color',
  'isActive',
] as const;

type CardField = (typeof CARD_FIELDS)[number];

type CardView = Awaited<ReturnType<FinanceFacade['getCard']>>;

const CARD_INPUT_FIELDS = {
  institutionId: z.string().uuid().optional(),
  accountId: z
    .string()
    .uuid()
    .describe('Cuenta de la tarjeta DEBIT; no se pone en una CREDIT.')
    .optional(),
  name: z.string().max(NAME_MAX_CHARS).optional(),
  type: z.enum(CARD_TYPES).optional(),
  network: z.enum(CARD_NETWORKS).optional(),
  lastFour: z
    .string()
    .regex(LAST_FOUR_PATTERN)
    .describe('Últimos cuatro dígitos de la tarjeta.')
    .optional(),
  statementClosingDay: z.number().int().min(1).max(31).optional(),
  paymentDueDay: z.number().int().min(1).max(31).optional(),
  color: z.string().max(COLOR_MAX_CHARS).optional(),
};

const CREATE_INPUT = z
  .object({
    institutionId: z
      .string()
      .uuid()
      .describe('Institución de la tarjeta, de finance_institution_list.'),
    accountId: CARD_INPUT_FIELDS.accountId,
    name: z
      .string()
      .max(NAME_MAX_CHARS)
      .describe('Nombre visible de la tarjeta, por ejemplo Visa Oro.'),
    type: z.enum(CARD_TYPES).describe('CREDIT o DEBIT.'),
    network: CARD_INPUT_FIELDS.network,
    lastFour: z
      .string()
      .regex(LAST_FOUR_PATTERN)
      .describe('Últimos cuatro dígitos de la tarjeta.'),
    statementClosingDay: CARD_INPUT_FIELDS.statementClosingDay,
    paymentDueDay: CARD_INPUT_FIELDS.paymentDueDay,
    color: CARD_INPUT_FIELDS.color,
  })
  .strict()
  .refine(
    (value) => value.type !== 'DEBIT' || typeof value.accountId === 'string',
    'Las tarjetas DEBIT requieren accountId',
  )
  .refine(
    (value) => value.type !== 'CREDIT' || value.accountId === undefined,
    'Las tarjetas CREDIT no llevan accountId',
  );

const UPDATE_INPUT = z
  .object({
    cardId: z
      .string()
      .uuid()
      .describe('Tarjeta a editar, de finance_card_list.'),
    institutionId: z.string().uuid().optional(),
    accountId: z.string().uuid().optional(),
    name: z.string().max(NAME_MAX_CHARS).optional(),
    type: z.enum(CARD_TYPES).optional(),
    network: z.enum(CARD_NETWORKS).optional(),
    lastFour: z.string().regex(LAST_FOUR_PATTERN).optional(),
    statementClosingDay: z.number().int().min(1).max(31).optional(),
    paymentDueDay: z.number().int().min(1).max(31).optional(),
    color: z.string().max(COLOR_MAX_CHARS).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) => value.type !== 'DEBIT' || typeof value.accountId === 'string',
    'Las tarjetas DEBIT requieren accountId',
  )
  .refine(
    (value) => value.type !== 'CREDIT' || value.accountId === undefined,
    'Las tarjetas CREDIT no llevan accountId',
  );

const BALANCE_INPUT = z
  .object({
    cardId: z
      .string()
      .uuid()
      .describe('Tarjeta de crédito, de finance_card_list.'),
    currency: z
      .string()
      .regex(CURRENCY_PATTERN)
      .describe('Moneda del saldo, en tres letras.'),
    balance: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Saldo que debe quedar, con dos decimales.'),
    creditLimit: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Límite de crédito de esa moneda; obligatorio en una CREDIT.')
      .optional(),
  })
  .strict();

const CREDIT_LIMIT_INPUT = z
  .object({
    cardId: z
      .string()
      .uuid()
      .describe('Tarjeta de crédito, de finance_card_list.'),
    currency: z
      .string()
      .regex(CURRENCY_PATTERN)
      .describe('Moneda del límite, en tres letras.'),
    creditLimit: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Límite de crédito nuevo, con dos decimales.'),
  })
  .strict();

const BALANCE_PROPERTIES: Record<string, JsonObject> = {
  currency: { type: 'string' },
  balance: { type: 'string' },
  creditLimit: { type: ['string', 'null'] },
  availableCredit: { type: ['string', 'null'] },
};

const CARD_RESULT_PROPERTIES: Record<string, JsonObject> = {
  cardId: { type: 'string' },
  name: { type: 'string' },
  type: { type: 'string' },
  network: { type: ['string', 'null'] },
  lastFour: { type: ['string', 'null'] },
  institutionId: { type: ['string', 'null'] },
  institutionName: { type: ['string', 'null'] },
  accountId: { type: ['string', 'null'] },
  accountName: { type: ['string', 'null'] },
  statementClosingDay: { type: ['number', 'null'] },
  paymentDueDay: { type: ['number', 'null'] },
  color: { type: ['string', 'null'] },
  isActive: { type: 'boolean' },
  balances: {
    type: 'array',
    items: {
      type: 'object',
      properties: { ...BALANCE_PROPERTIES },
      required: Object.keys(BALANCE_PROPERTIES),
      additionalProperties: false,
    },
  },
};

const CARD_PREVIOUS_PROPERTIES: Record<string, JsonObject> = {
  institutionId: { type: 'string' },
  accountId: { type: ['string', 'null'] },
  name: { type: 'string' },
  type: { type: 'string' },
  network: { type: ['string', 'null'] },
  lastFour: { type: ['string', 'null'] },
  statementClosingDay: { type: ['number', 'null'] },
  paymentDueDay: { type: ['number', 'null'] },
  color: { type: ['string', 'null'] },
  isActive: { type: 'boolean' },
};

const BALANCE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  cardId: { type: 'string' },
  currency: { type: 'string' },
  previousBalance: { type: ['string', 'null'] },
  previousCreditLimit: { type: ['string', 'null'] },
  hadPreviousBalance: { type: 'boolean' },
  balance: { type: 'string' },
  creditLimit: { type: ['string', 'null'] },
};

const CREDIT_LIMIT_RESULT_PROPERTIES: Record<string, JsonObject> = {
  cardId: { type: 'string' },
  currency: { type: 'string' },
  previousCreditLimit: { type: ['string', 'null'] },
  hadPreviousBalance: { type: 'boolean' },
  creditLimit: { type: 'string' },
  balance: { type: 'string' },
};

export function cardCreateDefinition({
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
    id: 'finance_card_create',
    moduleSlug: 'finance',
    title: 'Crear una tarjeta',
    version: 1,
    description:
      'Crea una tarjeta propia en una institución existente. Una tarjeta DEBIT pide la cuenta a la que está ligada y debe ser de la misma institución; una CREDIT no lleva cuenta. Se deshace mandándola a la papelera.',
    input: financeActionInput(CREATE_INPUT),
    outputSchema: cardResultSchema(),
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    preview,
    undo,
    undoCheck,
    validateOutput: validateCardResult,
  });
}

export function cardUpdateDefinition({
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
    id: 'finance_card_update',
    moduleSlug: 'finance',
    title: 'Editar una tarjeta',
    version: 1,
    description:
      'Cambia el nombre, el tipo, la institución, la cuenta ligada, la red, los últimos cuatro dígitos, los días de corte y pago, el color o el estado de una tarjeta propia. Se deshace devolviendo los valores anteriores, si nadie los cambió después.',
    input: financeActionInput(UPDATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        ...CARD_RESULT_PROPERTIES,
        changed: { type: 'array', items: { type: 'string' } },
        previous: {
          type: 'object',
          properties: { ...CARD_PREVIOUS_PROPERTIES },
          required: Object.keys(CARD_PREVIOUS_PROPERTIES),
          additionalProperties: false,
        },
      },
      required: [...Object.keys(CARD_RESULT_PROPERTIES), 'changed', 'previous'],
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
      const output = validateCardResult(value);
      if (!Array.isArray(output.changed) || !asObject(output.previous)) {
        throw new Error('Finance card update output is invalid');
      }
      return output;
    },
  });
}

export function cardBalanceUpdateDefinition({
  handler,
  preview,
}: {
  handler: AiActionHandler;
  preview: AiActionPreviewHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_card_balance_update',
    moduleSlug: 'finance',
    title: 'Cambiar el saldo de una tarjeta',
    version: 1,
    description:
      'Deja el saldo de una tarjeta de crédito en el importe indicado para una moneda y guarda su límite. Mueve saldo y reemplaza el saldo guardado, así que siempre pide confirmación y no se puede deshacer.',
    input: financeActionInput(BALANCE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...BALANCE_RESULT_PROPERTIES },
      required: Object.keys(BALANCE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler,
    preview,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.cardId !== 'string' ||
        typeof output.balance !== 'string'
      ) {
        throw new Error('Finance card balance output is invalid');
      }
      return output;
    },
  });
}

export function cardCreditLimitUpdateDefinition({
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
    id: 'finance_card_credit_limit_update',
    moduleSlug: 'finance',
    title: 'Cambiar el límite de una tarjeta',
    version: 1,
    description:
      'Cambia el límite de crédito de una tarjeta de crédito en una moneda sin tocar su saldo. Se deshace devolviendo el límite anterior, si nadie lo cambió después.',
    input: financeActionInput(CREDIT_LIMIT_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...CREDIT_LIMIT_RESULT_PROPERTIES },
      required: Object.keys(CREDIT_LIMIT_RESULT_PROPERTIES),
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
      const output = asObject(value);
      if (
        !output ||
        typeof output.cardId !== 'string' ||
        typeof output.creditLimit !== 'string'
      ) {
        throw new Error('Finance card credit limit output is invalid');
      }
      return output;
    },
  });
}

function cardResultSchema(): JsonObject {
  return {
    type: 'object',
    properties: { ...CARD_RESULT_PROPERTIES },
    required: Object.keys(CARD_RESULT_PROPERTIES),
    additionalProperties: false,
  };
}

function validateCardResult(value: unknown): JsonObject {
  const output = asObject(value);
  if (
    !output ||
    typeof output.cardId !== 'string' ||
    typeof output.name !== 'string'
  ) {
    throw new Error('Finance card output is invalid');
  }
  return output;
}

function cardResult(card: CardView): JsonObject {
  return {
    cardId: card.id,
    name: card.name,
    type: card.type,
    network: card.network,
    lastFour: card.lastFour,
    institutionId: card.institutionId,
    institutionName: card.institutionName,
    accountId: card.accountId,
    accountName: card.accountName,
    statementClosingDay: card.statementClosingDay,
    paymentDueDay: card.paymentDueDay,
    color: card.color,
    isActive: card.isActive,
    balances: card.balances.map((balance) => ({
      currency: balance.currency,
      balance: moneyText(balance.balance),
      creditLimit:
        balance.creditLimit === null ? null : moneyText(balance.creditLimit),
      availableCredit:
        balance.availableCredit === null
          ? null
          : moneyText(balance.availableCredit),
    })),
  };
}

function cardCommand(input: z.infer<typeof CREATE_INPUT>): CreateCardDto {
  return {
    institutionId: input.institutionId,
    name: input.name,
    type: input.type,
    lastFour: input.lastFour,
    ...(input.accountId ? { accountId: input.accountId } : {}),
    ...(input.network ? { network: input.network } : {}),
    ...(input.statementClosingDay !== undefined
      ? { statementClosingDay: input.statementClosingDay }
      : {}),
    ...(input.paymentDueDay !== undefined
      ? { paymentDueDay: input.paymentDueDay }
      : {}),
    ...(input.color !== undefined ? { color: input.color } : {}),
  };
}

export async function previewCardCreate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = CREATE_INPUT.parse(args);
  await runFinanceMutation({
    notFoundCode: 'INSTITUTION_NOT_FOUND',
    run: () => facade.getInstitution(ctx.userId, input.institutionId),
  });
  if (input.accountId) {
    await requireOwnedAccount({
      facade,
      userId: ctx.userId,
      accountId: input.accountId,
    });
  }
  return financePreview({
    summary: `Se crea la tarjeta ${input.name} de tipo ${input.type} terminada en ${input.lastFour}`,
    total: 1,
    examples: [{ label: input.name, detail: `•••• ${input.lastFour}` }],
    warnings: [],
  });
}

export async function executeCardCreate({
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
    notFoundCode: 'INSTITUTION_NOT_FOUND',
    run: () => facade.createCard(userId, cardCommand(input)),
  });
  return cardResult(created);
}

function changedCardFields(input: z.infer<typeof UPDATE_INPUT>): CardField[] {
  return CARD_FIELDS.filter((field) => input[field] !== undefined);
}

function cardUpdateCommand(
  input: z.infer<typeof UPDATE_INPUT>,
  changed: readonly CardField[],
): UpdateCardDto {
  const command: UpdateCardDto = {};
  for (const field of changed) {
    command[field] = input[field] as never;
  }
  return command;
}

function previousCardValues(card: CardView): JsonObject {
  return {
    institutionId: card.institutionId,
    accountId: card.accountId,
    name: card.name,
    type: card.type,
    network: card.network,
    lastFour: card.lastFour,
    statementClosingDay: card.statementClosingDay,
    paymentDueDay: card.paymentDueDay,
    color: card.color,
    isActive: card.isActive,
  };
}

export async function executeCardUpdate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPDATE_INPUT.parse(args);
  const current = await findCardOrFail({
    facade,
    userId,
    cardId: input.cardId,
  });
  const changed = changedCardFields(input);
  const updated = await runFinanceMutation({
    notFoundCode: 'ACCOUNT_OR_CARD_NOT_FOUND',
    run: () =>
      facade.updateCard(
        userId,
        input.cardId,
        cardUpdateCommand(input, changed),
      ),
  });
  return {
    ...cardResult(updated),
    changed: [...changed],
    previous: previousCardValues(current),
  };
}

async function findCardOrFail({
  facade,
  userId,
  cardId,
}: {
  facade: FinanceFacade;
  userId: string;
  cardId: string;
}): Promise<CardView> {
  return runFinanceMutation({
    notFoundCode: 'ACCOUNT_OR_CARD_NOT_FOUND',
    run: () => facade.getCard(userId, cardId),
  });
}

export async function previewCardUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = UPDATE_INPUT.parse(args);
  const card = await findCardOrFail({
    facade,
    userId: ctx.userId,
    cardId: input.cardId,
  });
  const changed = changedCardFields(input);
  return financePreview({
    summary:
      changed.length > 0
        ? `Se actualiza la tarjeta ${card.name}: ${changed.join(', ')}`
        : `Se revisa la tarjeta ${card.name} sin cambios`,
    total: 1,
    examples: [{ label: card.name, detail: `•••• ${card.lastFour ?? '----'}` }],
    warnings: [],
  });
}

function storedCardId({ payload }: AiActionUndoInput): string {
  const cardId = payload.cardId;
  if (typeof cardId === 'string' && cardId) {
    return cardId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no cardId',
    {},
  );
}

function createdCardId({ appliedResult, payload }: AiActionUndoInput): string {
  const cardId = appliedResult?.cardId ?? payload.cardId;
  if (typeof cardId === 'string' && cardId) {
    return cardId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no cardId',
    {},
  );
}

async function findCard({
  facade,
  userId,
  cardId,
}: {
  facade: FinanceFacade;
  userId: string;
  cardId: string;
}): Promise<CardView | null> {
  return facade.getCard(userId, cardId).catch((error: unknown) => {
    if (error instanceof NotFoundException) {
      return null;
    }
    throw error;
  });
}

export function cardCreateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const card = await findCard({
      facade,
      userId: ctx.userId,
      cardId: createdCardId(input),
    });
    return card ? null : 'UNDO_TARGET_MISSING';
  };
}

export function cardCreateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const cardId = createdCardId(input);
    await facade.deleteEntity(ctx.userId, { kind: 'card', id: cardId });
    return { cardId, deleted: true };
  };
}

type StoredCardUpdate = {
  cardId: string;
  changed: CardField[];
  previous: Record<string, unknown> | null;
};

function storedCardUpdate(input: AiActionUndoInput): StoredCardUpdate {
  const cardId = storedCardId(input);
  const applied = input.appliedResult ?? input.payload;
  const changed = applied.changed;
  if (!Array.isArray(changed)) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no changed card fields',
      {},
    );
  }
  return {
    cardId,
    changed: changed.filter((field): field is CardField =>
      CARD_FIELDS.includes(field as CardField),
    ),
    previous: asObject(applied.previous),
  };
}

export function cardUpdateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedCardUpdate(input);
    const current = await findCard({
      facade,
      userId: ctx.userId,
      cardId: stored.cardId,
    });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asObject(input.appliedResult) ?? {};
    const untouched = stored.changed.every(
      (field) => current[field] === applied[field],
    );
    return untouched ? null : 'UNDO_TARGET_CHANGED';
  };
}

export function cardUpdateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedCardUpdate(input);
    if (!stored.previous) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        'The stored action has no previous card values',
        {},
      );
    }
    const command: UpdateCardDto = {};
    for (const field of stored.changed) {
      command[field] = stored.previous[field] as never;
    }
    await runFinanceMutation({
      notFoundCode: 'ACCOUNT_OR_CARD_NOT_FOUND',
      run: () => facade.updateCard(ctx.userId, stored.cardId, command),
    });
    return { cardId: stored.cardId, restored: [...stored.changed] };
  };
}

function balanceRow(
  card: CardView,
  currency: string,
): CardView['balances'][number] | null {
  return (
    card.balances.find(
      (candidate) => candidate.currency === currency.toUpperCase(),
    ) ?? null
  );
}

function balanceCommand(
  input: z.infer<typeof BALANCE_INPUT>,
): UpdateCardBalanceDto {
  return {
    currency: input.currency,
    balance: toMoney(input.balance).toNumber(),
    ...(input.creditLimit !== undefined
      ? { creditLimit: toMoney(input.creditLimit).toNumber() }
      : {}),
  };
}

export async function executeCardBalanceUpdate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = BALANCE_INPUT.parse(args);
  const card = await findCardOrFail({ facade, userId, cardId: input.cardId });
  const previous = balanceRow(card, input.currency);
  const updated = await runFinanceMutation({
    notFoundCode: 'ACCOUNT_OR_CARD_NOT_FOUND',
    run: () =>
      facade.updateCardBalance(userId, input.cardId, balanceCommand(input)),
  });
  return {
    cardId: input.cardId,
    currency: updated.currency,
    previousBalance: previous ? moneyText(previous.balance) : null,
    previousCreditLimit:
      previous?.creditLimit == null ? null : moneyText(previous.creditLimit),
    hadPreviousBalance: Boolean(previous),
    balance: moneyText(updated.balance),
    creditLimit:
      updated.creditLimit === null ? null : moneyText(updated.creditLimit),
  };
}

export async function previewCardBalanceUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = BALANCE_INPUT.parse(args);
  const card = await findCardOrFail({
    facade,
    userId: ctx.userId,
    cardId: input.cardId,
  });
  const previous = balanceRow(card, input.currency);
  const before = previous ? moneyText(previous.balance) : '0.00';
  const after = toMoney(input.balance).toFixed(2);
  return financePreview({
    summary: `Se cambia el saldo de ${card.name} en ${input.currency}: de ${previewMoney(before, input.currency)} a ${previewMoney(after, input.currency)}`,
    total: 1,
    examples: [{ label: card.name, detail: `Saldo ${before} → ${after}` }],
    warnings: [IRREVERSIBLE_WARNING],
  });
}

export async function executeCardCreditLimitUpdate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = CREDIT_LIMIT_INPUT.parse(args);
  const card = await findCardOrFail({ facade, userId, cardId: input.cardId });
  const previous = balanceRow(card, input.currency);
  const updated = await runFinanceMutation({
    notFoundCode: 'ACCOUNT_OR_CARD_NOT_FOUND',
    run: () =>
      facade.updateCardCreditLimit(userId, input.cardId, {
        currency: input.currency,
        creditLimit: toMoney(input.creditLimit).toNumber(),
      }),
  });
  return {
    cardId: input.cardId,
    currency: updated.currency,
    previousCreditLimit:
      previous?.creditLimit == null ? null : moneyText(previous.creditLimit),
    hadPreviousBalance: Boolean(previous),
    creditLimit: moneyText(updated.creditLimit ?? '0'),
    balance: moneyText(updated.balance),
  };
}

export async function previewCardCreditLimitUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = CREDIT_LIMIT_INPUT.parse(args);
  const card = await findCardOrFail({
    facade,
    userId: ctx.userId,
    cardId: input.cardId,
  });
  const previous = balanceRow(card, input.currency);
  const before =
    previous?.creditLimit == null ? '0.00' : moneyText(previous.creditLimit);
  const after = toMoney(input.creditLimit).toFixed(2);
  return financePreview({
    summary: `Se cambia el límite de ${card.name} en ${input.currency}: de ${previewMoney(before, input.currency)} a ${previewMoney(after, input.currency)}`,
    total: 1,
    examples: [{ label: card.name, detail: `Límite ${before} → ${after}` }],
    warnings: [],
  });
}

function creditLimitUndoState(input: AiActionUndoInput): {
  cardId: string;
  currency: string;
  previousCreditLimit: string | null;
  hadPreviousBalance: boolean;
  creditLimit: string;
} {
  const applied = asObject(input.appliedResult) ?? {};
  const cardId = applied.cardId ?? input.payload.cardId;
  const currency = applied.currency ?? input.payload.currency;
  if (
    typeof cardId !== 'string' ||
    typeof currency !== 'string' ||
    typeof applied.creditLimit !== 'string' ||
    typeof applied.hadPreviousBalance !== 'boolean'
  ) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored credit limit action is incomplete',
      {},
    );
  }
  return {
    cardId,
    currency,
    previousCreditLimit:
      typeof applied.previousCreditLimit === 'string'
        ? applied.previousCreditLimit
        : null,
    hadPreviousBalance: applied.hadPreviousBalance,
    creditLimit: applied.creditLimit,
  };
}

export function cardCreditLimitUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const state = creditLimitUndoState(input);
    const card = await findCard({
      facade,
      userId: ctx.userId,
      cardId: state.cardId,
    });
    if (!card) {
      return 'UNDO_TARGET_MISSING';
    }
    const row = balanceRow(card, state.currency);
    if (!row) {
      return 'UNDO_TARGET_CHANGED';
    }
    const limit = row.creditLimit === null ? null : moneyText(row.creditLimit);
    return limit === state.creditLimit ? null : 'UNDO_TARGET_CHANGED';
  };
}

export function cardCreditLimitUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const state = creditLimitUndoState(input);
    if (!state.hadPreviousBalance) {
      await runFinanceMutation({
        notFoundCode: 'ACCOUNT_OR_CARD_NOT_FOUND',
        run: () =>
          facade.deleteCardBalance(ctx.userId, state.cardId, state.currency),
      });
      return {
        cardId: state.cardId,
        currency: state.currency,
        creditLimit: null,
      };
    }
    const updated = await runFinanceMutation({
      notFoundCode: 'ACCOUNT_OR_CARD_NOT_FOUND',
      run: () =>
        facade.updateCardCreditLimit(ctx.userId, state.cardId, {
          currency: state.currency,
          creditLimit: toMoney(state.previousCreditLimit ?? '0').toNumber(),
        }),
    });
    return {
      cardId: state.cardId,
      currency: state.currency,
      creditLimit:
        updated.creditLimit === null ? null : moneyText(updated.creditLimit),
    };
  };
}
