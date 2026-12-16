import {
  AiCapabilityError,
  defineAiAction,
  type AiActionHandler,
  type AiActionPreview,
  type AiActionPreviewHandler,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import type { UpdateCardPaymentDto } from '../ledger/presentation/dto/create-card-payment.dto';
import type { UpdateTransferDto } from '../ledger/presentation/dto/create-transfer.dto';
import {
  TRANSFER_LOCKED_MESSAGE,
  TRANSFER_TARGET_NOT_ACCOUNT_MESSAGE,
} from '../shared/domain/transfer';
import { resolveLocalMoment } from '../shared/domain/local-day';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import { runFinanceMutation } from './finance-ai-errors';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewMoney,
} from './finance-ai-preview';
import { requireOwnedAccount, requireOwnedCard } from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const INSTANT_DATE_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const DESCRIPTION_MAX_CHARS = 200;
const TRANSACTION_STATUSES = ['PENDING', 'CONFIRMED', 'CANCELLED'] as const;
const TRANSFER_RAILS = [
  'ACH',
  'WIRE',
  'CARD',
  'CASH',
  'INTERNAL',
  'OTHER',
] as const;
const PENDING = 'PENDING';

const TRANSFER_DATE_INPUT = z
  .string()
  .refine(
    (value) =>
      DATE_ONLY_PATTERN.test(value) || INSTANT_DATE_PATTERN.test(value),
    'La fecha debe ser AAAA-MM-DD o un instante ISO con zona',
  );

const TRANSFER_UPDATE_INPUT = z
  .object({
    transferId: z
      .string()
      .uuid()
      .describe('Id de una de las dos patas de la transferencia pendiente.'),
    fromAccountId: z
      .string()
      .uuid()
      .describe('Cuenta de origen nueva, de finance_account_list.')
      .optional(),
    toAccountId: z
      .string()
      .uuid()
      .describe('Cuenta de destino nueva, de finance_account_list.')
      .optional(),
    toCardId: z.string().uuid().optional(),
    fromCardId: z.string().uuid().optional(),
    amount: z.string().regex(MONEY_PATTERN).optional(),
    currency: z.string().regex(CURRENCY_PATTERN).optional(),
    transactionDate: TRANSFER_DATE_INPUT.optional(),
    description: z.string().max(DESCRIPTION_MAX_CHARS).optional(),
    notes: z.string().optional(),
    status: z.enum(TRANSACTION_STATUSES).optional(),
    rail: z.enum(TRANSFER_RAILS).optional(),
    fee: z
      .object({
        amount: z.string().regex(MONEY_PATTERN),
        categoryId: z.string().uuid().optional(),
      })
      .strict()
      .optional(),
    destinationPending: z.boolean().optional(),
    exchangeRate: z.number().positive().optional(),
    receivedAmount: z.string().regex(MONEY_PATTERN).optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.amount === undefined || toMoney(value.amount).greaterThan(0),
    'El importe debe ser mayor que cero',
  )
  .refine(
    (value) =>
      value.fee === undefined || toMoney(value.fee.amount).greaterThan(0),
    'La comisión debe ser mayor que cero',
  );

const CARD_PAYMENT_UPDATE_INPUT = z
  .object({
    paymentId: z
      .string()
      .uuid()
      .describe('Id de una de las dos patas del pago de tarjeta pendiente.'),
    fromAccountId: z.string().uuid().optional(),
    cardId: z.string().uuid().optional(),
    amount: z.string().regex(MONEY_PATTERN).optional(),
    currency: z.string().regex(CURRENCY_PATTERN).optional(),
    transactionDate: TRANSFER_DATE_INPUT.optional(),
    description: z.string().max(DESCRIPTION_MAX_CHARS).optional(),
    notes: z.string().optional(),
    status: z.enum(TRANSACTION_STATUSES).optional(),
    statementId: z.string().uuid().optional(),
    duplicateAcknowledged: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.amount === undefined || toMoney(value.amount).greaterThan(0),
    'El importe debe ser mayor que cero',
  );

const TRANSFER_RESULT_PROPERTIES: Record<string, JsonObject> = {
  transferGroupId: { type: 'string' },
  transactionId: { type: 'string' },
  fromAccountId: { type: ['string', 'null'] },
  fromAccountName: { type: ['string', 'null'] },
  toAccountId: { type: ['string', 'null'] },
  toAccountName: { type: ['string', 'null'] },
  amount: { type: 'string' },
  currency: { type: 'string' },
  transactionDate: { type: 'string' },
  description: { type: ['string', 'null'] },
  notes: { type: ['string', 'null'] },
  changed: { type: 'array', items: { type: 'string' } },
};

const CARD_PAYMENT_RESULT_PROPERTIES: Record<string, JsonObject> = {
  transferGroupId: { type: 'string' },
  transactionId: { type: 'string' },
  accountId: { type: ['string', 'null'] },
  accountName: { type: ['string', 'null'] },
  cardId: { type: ['string', 'null'] },
  cardName: { type: ['string', 'null'] },
  amount: { type: 'string' },
  currency: { type: 'string' },
  transactionDate: { type: 'string' },
  description: { type: ['string', 'null'] },
  notes: { type: ['string', 'null'] },
  changed: { type: 'array', items: { type: 'string' } },
};

type OperationLeg = {
  id: string;
  type: string;
  legRole: string | null;
  accountId: string | null;
  cardId: string | null;
  accountName: string | null;
  cardName: string | null;
  amount: string;
  currency: string;
  exchangeRate: string | null;
  categoryId: string | null;
  status: string;
  transactionDate: string;
  description: string | null;
  notes: string | null;
};

type OperationView = {
  transferGroupId: string;
  legs: OperationLeg[];
};

export function transferUpdateDefinition({
  handler,
  preview,
}: {
  handler: AiActionHandler;
  preview: AiActionPreviewHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_transfer_update',
    moduleSlug: 'finance',
    title: 'Editar una transferencia pendiente',
    version: 1,
    description:
      'Reemplaza los dos movimientos de una transferencia pendiente: cuentas, importe, moneda, fecha, descripción o notas. Mueve saldos y reemplaza los movimientos anteriores, así que siempre pide confirmación y no se puede deshacer.',
    input: financeActionInput(TRANSFER_UPDATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...TRANSFER_RESULT_PROPERTIES },
      required: Object.keys(TRANSFER_RESULT_PROPERTIES),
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
        typeof output.transactionId !== 'string' ||
        typeof output.amount !== 'string'
      ) {
        throw new Error('Finance transfer update output is invalid');
      }
      return output;
    },
  });
}

export function cardPaymentUpdateDefinition({
  handler,
  preview,
}: {
  handler: AiActionHandler;
  preview: AiActionPreviewHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_card_payment_update',
    moduleSlug: 'finance',
    title: 'Editar un pago de tarjeta pendiente',
    version: 1,
    description:
      'Cambia el importe, la moneda, la fecha, la descripción o las notas de un pago de tarjeta pendiente. Mueve saldos, así que siempre pide confirmación y no se puede deshacer.',
    input: financeActionInput(CARD_PAYMENT_UPDATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...CARD_PAYMENT_RESULT_PROPERTIES },
      required: Object.keys(CARD_PAYMENT_RESULT_PROPERTIES),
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
        typeof output.transactionId !== 'string' ||
        typeof output.amount !== 'string'
      ) {
        throw new Error('Finance card payment update output is invalid');
      }
      return output;
    },
  });
}

function findSourceLeg(legs: readonly OperationLeg[]): OperationLeg | null {
  return (
    legs.find((leg) => leg.legRole === 'SOURCE') ??
    legs.find((leg) => leg.type === 'DEBIT') ??
    null
  );
}

function findDestinationLeg(
  legs: readonly OperationLeg[],
): OperationLeg | null {
  return (
    legs.find((leg) => leg.legRole === 'DESTINATION') ??
    legs.find((leg) => leg.type === 'CREDIT') ??
    null
  );
}

async function readOperation({
  facade,
  userId,
  legId,
}: {
  facade: FinanceFacade;
  userId: string;
  legId: string;
}): Promise<OperationView> {
  const operation = await runFinanceMutation({
    notFoundCode: 'TRANSFER_NOT_FOUND',
    run: () => facade.getOperationLegs(userId, legId),
  });
  if (!operation) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'El movimiento no pertenece a una transferencia',
      { legId },
    );
  }
  return operation;
}

function assertPendingOperation(legs: readonly OperationLeg[]): void {
  if (!legs.every((leg) => leg.status === PENDING)) {
    throw new AiCapabilityError(
      'CAPABILITY_CONFLICT',
      TRANSFER_LOCKED_MESSAGE,
      {},
    );
  }
}

type TransferOperation = {
  transferGroupId: string;
  debit: OperationLeg;
  credit: OperationLeg;
  legs: readonly OperationLeg[];
};

async function readTransferOperation({
  facade,
  userId,
  transferId,
}: {
  facade: FinanceFacade;
  userId: string;
  transferId: string;
}): Promise<TransferOperation> {
  const { transferGroupId, legs } = await readOperation({
    facade,
    userId,
    legId: transferId,
  });
  const debit = findSourceLeg(legs);
  const credit = findDestinationLeg(legs);
  if (!debit || !credit) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'No se encontraron los movimientos de la transferencia',
      { transferId },
    );
  }
  if (debit.cardId || credit.cardId) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      TRANSFER_TARGET_NOT_ACCOUNT_MESSAGE,
      { transferId },
    );
  }
  assertPendingOperation(legs);
  return { transferGroupId, debit, credit, legs };
}

type CardPaymentOperation = {
  transferGroupId: string;
  debit: OperationLeg;
  credit: OperationLeg;
  legs: readonly OperationLeg[];
};

async function readCardPaymentOperation({
  facade,
  userId,
  paymentId,
}: {
  facade: FinanceFacade;
  userId: string;
  paymentId: string;
}): Promise<CardPaymentOperation> {
  const { transferGroupId, legs } = await readOperation({
    facade,
    userId,
    legId: paymentId,
  });
  const debit =
    legs.find((leg) => leg.legRole === 'SOURCE') ??
    legs.find((leg) => leg.type === 'CARD_PAYMENT') ??
    null;
  const credit =
    legs.find((leg) => leg.legRole === 'DESTINATION') ??
    legs.find((leg) => leg.cardId !== null) ??
    null;
  if (!debit || !credit || debit.type !== 'CARD_PAYMENT') {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'El movimiento no es un pago de tarjeta',
      { paymentId },
    );
  }
  assertPendingOperation(legs);
  return { transferGroupId, debit, credit, legs };
}

function instantDate({
  date,
  timeZone,
  now,
}: {
  date: string | undefined;
  timeZone: string;
  now: Date;
}): string | undefined {
  if (!date) {
    return undefined;
  }
  return resolveLocalMoment({ timezone: timeZone, date, now }).toISOString();
}

function assertNoCardTargets(input: {
  toCardId?: string;
  fromCardId?: string;
}): void {
  if (input.toCardId || input.fromCardId) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      TRANSFER_TARGET_NOT_ACCOUNT_MESSAGE,
      {},
    );
  }
}

const TRANSFER_TRACKED_FIELDS = [
  'fromAccountId',
  'toAccountId',
  'amount',
  'currency',
  'transactionDate',
  'description',
  'notes',
  'fee',
  'exchangeRate',
  'receivedAmount',
] as const;

function changedTransferFields(
  input: z.infer<typeof TRANSFER_UPDATE_INPUT>,
): string[] {
  return TRANSFER_TRACKED_FIELDS.filter((field) => input[field] !== undefined);
}

function transferUpdateCommand({
  input,
  changed,
  timeZone,
  now,
}: {
  input: z.infer<typeof TRANSFER_UPDATE_INPUT>;
  changed: readonly string[];
  timeZone: string;
  now: Date;
}): UpdateTransferDto {
  const command: UpdateTransferDto = {};
  for (const field of changed) {
    if (field === 'amount' && input.amount) {
      command.amount = toMoney(input.amount).toNumber();
      continue;
    }
    if (field === 'receivedAmount' && input.receivedAmount) {
      command.receivedAmount = toMoney(input.receivedAmount).toNumber();
      continue;
    }
    if (field === 'fee' && input.fee) {
      command.fee = {
        amount: toMoney(input.fee.amount).toNumber(),
        ...(input.fee.categoryId ? { categoryId: input.fee.categoryId } : {}),
      };
      continue;
    }
    if (field === 'transactionDate' && input.transactionDate) {
      command.transactionDate = instantDate({
        date: input.transactionDate,
        timeZone,
        now,
      });
      continue;
    }
    command[field] = input[field] as never;
  }
  return command;
}

function transferResult({
  operation,
  changed,
}: {
  operation: TransferOperation;
  changed: readonly string[];
}): JsonObject {
  return {
    transferGroupId: operation.transferGroupId,
    transactionId: operation.debit.id,
    fromAccountId: operation.debit.accountId,
    fromAccountName: operation.debit.accountName,
    toAccountId: operation.credit.accountId,
    toAccountName: operation.credit.accountName,
    amount: moneyText(operation.debit.amount),
    currency: operation.debit.currency,
    transactionDate: operation.debit.transactionDate,
    description: operation.debit.description,
    notes: operation.debit.notes,
    changed: [...changed],
  };
}

export async function executeTransferUpdate({
  facade,
  userId,
  timeZone,
  now,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  timeZone: string;
  now: Date;
  args: unknown;
}): Promise<JsonObject> {
  const input = TRANSFER_UPDATE_INPUT.parse(args);
  assertNoCardTargets(input);
  await readTransferOperation({
    facade,
    userId,
    transferId: input.transferId,
  });
  const changed = changedTransferFields(input);
  await runFinanceMutation({
    notFoundCode: 'TRANSFER_NOT_FOUND',
    run: () =>
      facade.updateTransfer(
        userId,
        input.transferId,
        transferUpdateCommand({ input, changed, timeZone, now }),
      ),
  });
  const updated = await readTransferOperation({
    facade,
    userId,
    transferId: input.transferId,
  });
  return transferResult({ operation: updated, changed });
}

function accountBalanceAfter({
  balance,
  amount,
  direction,
}: {
  balance: string;
  amount: string;
  direction: 'out' | 'in';
}): { before: string; after: string } {
  const before = moneyText(balance);
  const moved =
    direction === 'out'
      ? toMoney(before).minus(toMoney(amount))
      : toMoney(before).plus(toMoney(amount));
  return { before, after: moved.toFixed(2) };
}

type PreviewAccount = Awaited<
  ReturnType<FinanceFacade['listAccounts']>
>[number];

/** Los ejemplos de la transferencia: importe antes y después y saldos. */
function transferPreviewExamples({
  from,
  to,
  operation,
  nextAmount,
  currency,
}: {
  from: PreviewAccount;
  to: PreviewAccount;
  operation: TransferOperation;
  nextAmount: string;
  currency: string;
}): { label: string; detail: string }[] {
  return [
    accountTransferExample({
      account: from,
      direction: 'out',
      amount: nextAmount,
      currency,
      fallbackDetail: `${moneyText(operation.debit.amount)} → ${nextAmount}`,
    }),
    accountTransferExample({
      account: to,
      direction: 'in',
      amount: nextAmount,
      currency,
      fallbackDetail: `${operation.credit.amount} de destino`,
    }),
  ];
}

function accountTransferExample({
  account,
  direction,
  amount,
  currency,
  fallbackDetail,
}: {
  account: PreviewAccount;
  direction: 'out' | 'in';
  amount: string;
  currency: string;
  fallbackDetail: string;
}): { label: string; detail: string } {
  if (account.currency !== currency) {
    return { label: account.name, detail: fallbackDetail };
  }
  const balance = accountBalanceAfter({
    balance: account.balance,
    amount,
    direction,
  });
  return {
    label: account.name,
    detail: `Saldo ${balance.before} → ${balance.after}`,
  };
}

export async function previewTransferUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = TRANSFER_UPDATE_INPUT.parse(args);
  assertNoCardTargets(input);
  const operation = await readTransferOperation({
    facade,
    userId: ctx.userId,
    transferId: input.transferId,
  });
  const fromAccountId = input.fromAccountId ?? operation.debit.accountId;
  const toAccountId = input.toAccountId ?? operation.credit.accountId;
  if (!fromAccountId || !toAccountId) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      TRANSFER_TARGET_NOT_ACCOUNT_MESSAGE,
      {},
    );
  }
  const [from, to] = await Promise.all([
    requireOwnedAccount({
      facade,
      userId: ctx.userId,
      accountId: fromAccountId,
    }),
    requireOwnedAccount({ facade, userId: ctx.userId, accountId: toAccountId }),
  ]);
  const nextAmount = input.amount ?? moneyText(operation.debit.amount);
  const currency = input.currency ?? operation.debit.currency;
  const examples = transferPreviewExamples({
    from,
    to,
    operation,
    nextAmount,
    currency,
  });
  return financePreview({
    summary: `Se reemplaza la transferencia de ${from.name} a ${to.name}: ${previewMoney(moneyText(operation.debit.amount), currency)} → ${previewMoney(nextAmount, currency)}`,
    total: 2,
    examples,
    warnings: [IRREVERSIBLE_WARNING],
  });
}

const CARD_PAYMENT_TRACKED_FIELDS = [
  'amount',
  'currency',
  'transactionDate',
  'description',
  'notes',
] as const;

function changedCardPaymentFields(
  input: z.infer<typeof CARD_PAYMENT_UPDATE_INPUT>,
): string[] {
  return CARD_PAYMENT_TRACKED_FIELDS.filter(
    (field) => input[field] !== undefined,
  );
}

function cardPaymentUpdateCommand({
  input,
  changed,
  timeZone,
  now,
}: {
  input: z.infer<typeof CARD_PAYMENT_UPDATE_INPUT>;
  changed: readonly string[];
  timeZone: string;
  now: Date;
}): UpdateCardPaymentDto {
  const command: UpdateCardPaymentDto = {};
  for (const field of changed) {
    if (field === 'amount' && input.amount) {
      command.amount = toMoney(input.amount).toNumber();
      continue;
    }
    if (field === 'transactionDate' && input.transactionDate) {
      command.transactionDate = instantDate({
        date: input.transactionDate,
        timeZone,
        now,
      });
      continue;
    }
    command[field] = input[field] as never;
  }
  return command;
}

function cardPaymentResult({
  operation,
  changed,
}: {
  operation: CardPaymentOperation;
  changed: readonly string[];
}): JsonObject {
  return {
    transferGroupId: operation.transferGroupId,
    transactionId: operation.debit.id,
    accountId: operation.debit.accountId,
    accountName: operation.debit.accountName,
    cardId: operation.credit.cardId,
    cardName: operation.credit.cardName,
    amount: moneyText(operation.debit.amount),
    currency: operation.debit.currency,
    transactionDate: operation.debit.transactionDate,
    description: operation.debit.description,
    notes: operation.debit.notes,
    changed: [...changed],
  };
}

export async function executeCardPaymentUpdate({
  facade,
  userId,
  timeZone,
  now,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  timeZone: string;
  now: Date;
  args: unknown;
}): Promise<JsonObject> {
  const input = CARD_PAYMENT_UPDATE_INPUT.parse(args);
  await readCardPaymentOperation({
    facade,
    userId,
    paymentId: input.paymentId,
  });
  const changed = changedCardPaymentFields(input);
  await runFinanceMutation({
    notFoundCode: 'TRANSFER_NOT_FOUND',
    run: () =>
      facade.updateCardPayment(
        userId,
        input.paymentId,
        cardPaymentUpdateCommand({ input, changed, timeZone, now }),
      ),
  });
  const updated = await readCardPaymentOperation({
    facade,
    userId,
    paymentId: input.paymentId,
  });
  return cardPaymentResult({ operation: updated, changed });
}

export async function previewCardPaymentUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = CARD_PAYMENT_UPDATE_INPUT.parse(args);
  const operation = await readCardPaymentOperation({
    facade,
    userId: ctx.userId,
    paymentId: input.paymentId,
  });
  const nextAmount = input.amount ?? moneyText(operation.debit.amount);
  const currency = input.currency ?? operation.debit.currency;
  const examples = await cardPaymentPreviewExamples({
    facade,
    userId: ctx.userId,
    operation,
    nextAmount,
    currency,
  });
  return financePreview({
    summary: `Se cambia el pago de ${operation.credit.cardName ?? 'la tarjeta'}: ${previewMoney(moneyText(operation.debit.amount), currency)} → ${previewMoney(nextAmount, currency)}`,
    total: 2,
    examples,
    warnings: [IRREVERSIBLE_WARNING],
  });
}

/** Los saldos que toca el pago de tarjeta, con su antes y después. */
async function cardPaymentPreviewExamples({
  facade,
  userId,
  operation,
  nextAmount,
  currency,
}: {
  facade: FinanceFacade;
  userId: string;
  operation: CardPaymentOperation;
  nextAmount: string;
  currency: string;
}): Promise<{ label: string; detail: string }[]> {
  const examples: { label: string; detail: string }[] = [];
  if (operation.debit.accountId) {
    const account = await requireOwnedAccount({
      facade,
      userId,
      accountId: operation.debit.accountId,
    });
    examples.push(
      paymentAccountExample({
        account,
        amount: nextAmount,
        currency,
      }),
    );
  }
  if (operation.credit.cardId) {
    const card = await requireOwnedCard({
      facade,
      userId,
      cardId: operation.credit.cardId,
    });
    examples.push(paymentCardExample({ card, amount: nextAmount, currency }));
  }
  return examples;
}

function paymentAccountExample({
  account,
  amount,
  currency,
}: {
  account: PreviewAccount;
  amount: string;
  currency: string;
}): { label: string; detail: string } {
  if (account.currency !== currency) {
    return { label: account.name, detail: moneyText(account.balance) };
  }
  const balance = accountBalanceAfter({
    balance: account.balance,
    amount,
    direction: 'out',
  });
  return {
    label: account.name,
    detail: `Saldo ${balance.before} → ${balance.after}`,
  };
}

function paymentCardExample({
  card,
  amount,
  currency,
}: {
  card: Awaited<ReturnType<FinanceFacade['getCard']>>;
  amount: string;
  currency: string;
}): { label: string; detail: string } {
  const row = card.balances.find(
    (candidate) => candidate.currency === currency,
  );
  const balance = accountBalanceAfter({
    balance: row ? moneyText(row.balance) : '0.00',
    amount,
    direction: 'in',
  });
  return {
    label: card.name,
    detail: `Saldo ${balance.before} → ${balance.after}`,
  };
}
