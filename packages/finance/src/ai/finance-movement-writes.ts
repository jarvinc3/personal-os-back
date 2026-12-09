import {
  defineAiAction,
  type AiActionHandler,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { resolveLocalMoment } from '../shared/domain/local-day';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
import {
  appliedTransactionId,
  findTransaction,
  requireOwnedAccount,
  requireOwnedCard,
} from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DESCRIPTION_MAX_CHARS = 200;
const NOTES_MAX_CHARS = 500;

const TRANSFER_INPUT = z
  .object({
    fromAccountId: z
      .string()
      .uuid()
      .describe('Cuenta de origen, de finance_account_list.'),
    toAccountId: z
      .string()
      .uuid()
      .describe('Cuenta de destino, de finance_account_list.'),
    amount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Importe con dos decimales, mayor que cero.'),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .describe('Moneda del importe; si se omite, la moneda base del usuario.')
      .optional(),
    transactionDate: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Día de la transferencia (AAAA-MM-DD); si se omite, hoy.')
      .optional(),
    description: z.string().trim().min(1).max(DESCRIPTION_MAX_CHARS).optional(),
    notes: z.string().trim().max(NOTES_MAX_CHARS).optional(),
  })
  .strict()
  .refine(
    (value) => value.fromAccountId !== value.toAccountId,
    'El origen y el destino deben ser cuentas distintas',
  )
  .refine(
    (value) => toMoney(value.amount).greaterThan(0),
    'El importe debe ser mayor que cero',
  );

const CARD_PAYMENT_INPUT = z
  .object({
    fromAccountId: z
      .string()
      .uuid()
      .describe('Cuenta desde la que sale el dinero, de finance_account_list.'),
    cardId: z
      .string()
      .uuid()
      .describe('Tarjeta que se paga, de finance_card_list.'),
    amount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Importe con dos decimales, mayor que cero.'),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .describe('Moneda del pago; si se omite, la moneda base del usuario.')
      .optional(),
    transactionDate: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Día del pago (AAAA-MM-DD); si se omite, hoy.')
      .optional(),
    description: z.string().trim().min(1).max(DESCRIPTION_MAX_CHARS).optional(),
  })
  .strict()
  .refine(
    (value) => toMoney(value.amount).greaterThan(0),
    'El importe debe ser mayor que cero',
  );

const TRANSFER_RESULT_PROPERTIES: Record<string, JsonObject> = {
  transferGroupId: { type: 'string' },
  transactionId: { type: 'string' },
  fromAccountName: { type: 'string' },
  toAccountName: { type: 'string' },
  amount: { type: 'string' },
  currency: { type: 'string' },
  transactionDate: { type: 'string' },
};

const CARD_PAYMENT_RESULT_PROPERTIES: Record<string, JsonObject> = {
  transferGroupId: { type: 'string' },
  transactionId: { type: 'string' },
  fromAccountName: { type: 'string' },
  cardName: { type: 'string' },
  amount: { type: 'string' },
  currency: { type: 'string' },
  transactionDate: { type: 'string' },
};

export function transferCreateDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_transfer_create',
    moduleSlug: 'finance',
    title: 'Transferir entre cuentas',
    version: 1,
    description:
      'Mueve dinero de una cuenta propia a otra. Elige ambas cuentas con finance_account_list. Se deshace con la reversión de la transferencia, que deja los dos movimientos originales.',
    input: financeActionInput(TRANSFER_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...TRANSFER_RESULT_PROPERTIES },
      required: Object.keys(TRANSFER_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    undo,
    undoCheck,
    validateOutput: validateMovementResult,
  });
}

export function cardPaymentCreateDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_card_payment_create',
    moduleSlug: 'finance',
    title: 'Pagar una tarjeta desde una cuenta',
    version: 1,
    description:
      'Paga una tarjeta de crédito propia con dinero de una cuenta. Mueve saldo y no cuenta como gasto. Elige la cuenta y la tarjeta con finance_account_list y finance_card_list. Se deshace con la reversión del pago, que deja los dos movimientos originales.',
    input: financeActionInput(CARD_PAYMENT_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...CARD_PAYMENT_RESULT_PROPERTIES },
      required: Object.keys(CARD_PAYMENT_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    undo,
    undoCheck,
    validateOutput: validateMovementResult,
  });
}

function validateMovementResult(value: unknown): JsonObject {
  const output = asObject(value);
  if (
    !output ||
    typeof output.transferGroupId !== 'string' ||
    typeof output.transactionId !== 'string' ||
    typeof output.amount !== 'string'
  ) {
    throw new Error('Finance movement output is invalid');
  }
  return output;
}

export async function executeTransferCreate({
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
  const input = TRANSFER_INPUT.parse(args);
  const [from, to] = await Promise.all([
    requireOwnedAccount({ facade, userId, accountId: input.fromAccountId }),
    requireOwnedAccount({ facade, userId, accountId: input.toAccountId }),
  ]);
  const created = await facade.createTransferTransaction(userId, {
    fromAccountId: from.id,
    toAccountId: to.id,
    amount: toMoney(input.amount).toNumber(),
    ...(input.currency ? { currency: input.currency } : {}),
    transactionDate: transferDate({
      date: input.transactionDate,
      timeZone,
      now,
    }),
    ...(input.description ? { description: input.description } : {}),
    ...(input.notes ? { notes: input.notes } : {}),
    source: 'AI',
  });
  return {
    transferGroupId: created.transferGroupId,
    transactionId: created.debit.id,
    fromAccountName: from.name,
    toAccountName: to.name,
    amount: moneyText(created.debit.amount),
    currency: created.debit.currency,
    transactionDate: created.debit.transactionDate,
  };
}

export async function executeCardPaymentCreate({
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
  const input = CARD_PAYMENT_INPUT.parse(args);
  const [account, card] = await Promise.all([
    requireOwnedAccount({ facade, userId, accountId: input.fromAccountId }),
    requireOwnedCard({ facade, userId, cardId: input.cardId }),
  ]);
  const created = await facade.createCardPayment(userId, {
    fromAccountId: account.id,
    cardId: card.id,
    amount: toMoney(input.amount).toNumber(),
    ...(input.currency ? { currency: input.currency } : {}),
    transactionDate: transferDate({
      date: input.transactionDate,
      timeZone,
      now,
    }),
    ...(input.description ? { description: input.description } : {}),
    source: 'AI',
  });
  return {
    transferGroupId: created.transferGroupId,
    transactionId: created.debit.id,
    fromAccountName: account.name,
    cardName: card.name,
    amount: moneyText(created.debit.amount),
    currency: created.debit.currency,
    transactionDate: created.debit.transactionDate,
  };
}

function transferDate({
  date,
  timeZone,
  now,
}: {
  date: string | undefined;
  timeZone: string;
  now: Date;
}): string {
  return resolveLocalMoment({ timezone: timeZone, date, now }).toISOString();
}

/**
 * Las dos patas tienen que seguir confirmadas para reversar la operación; si
 * alguien la tocó, se respeta ese cambio.
 */
export function movementUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const current = await findTransaction({
      facade,
      userId: ctx.userId,
      transactionId: appliedTransactionId(input),
    });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    return current.status === 'CONFIRMED' ? null : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa de una transferencia o un pago de tarjeta: reversa sus dos patas. */
export function movementUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const transactionId = appliedTransactionId(input);
    await facade.reverseTransfer(ctx.userId, transactionId);
    const transferGroupId =
      input.appliedResult?.transferGroupId ?? input.payload.transferGroupId;
    return {
      transactionId,
      transferGroupId:
        typeof transferGroupId === 'string' ? transferGroupId : null,
      status: 'REVERSED',
    };
  };
}
