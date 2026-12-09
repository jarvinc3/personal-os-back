import {
  AiCapabilityError,
  defineAiAction,
  type AiActionHandler,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import { requireOwnedAccount, requireOwnedCard } from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const DESCRIPTION_MAX_CHARS = 200;

const ADJUST_INPUT = z
  .object({
    accountId: z
      .string()
      .uuid()
      .describe('Cuenta a ajustar, de finance_account_list.')
      .optional(),
    cardId: z
      .string()
      .uuid()
      .describe('Tarjeta a ajustar, de finance_card_list.')
      .optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .describe('Moneda del saldo; obligatoria en una tarjeta.')
      .optional(),
    balance: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Saldo que debe quedar, con dos decimales.'),
    description: z
      .string()
      .trim()
      .min(1)
      .max(DESCRIPTION_MAX_CHARS)
      .describe('Motivo corto del ajuste, para el movimiento.')
      .optional(),
  })
  .strict()
  .refine(
    (value) => Boolean(value.accountId) !== Boolean(value.cardId),
    'Indica exactamente uno de accountId o cardId',
  );

const ADJUST_RESULT_PROPERTIES: Record<string, JsonObject> = {
  accountId: { type: ['string', 'null'] },
  cardId: { type: ['string', 'null'] },
  currency: { type: 'string' },
  previousBalance: { type: 'string' },
  balance: { type: 'string' },
  adjusted: { type: 'boolean' },
  transactionId: { type: ['string', 'null'] },
};

/** El saldo vigente del objetivo en la moneda del ajuste. */
type TargetBalance = { currency: string; balance: string };

export function balanceAdjustDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_balance_adjust',
    moduleSlug: 'finance',
    title: 'Ajustar el saldo de una cuenta o tarjeta',
    version: 1,
    description:
      'Deja el saldo de una cuenta o tarjeta en el importe indicado, con un movimiento de ajuste. Mueve saldo: siempre pide confirmación, aunque el usuario tenga desactivada la confirmación de acciones. Se deshace dejando el saldo anterior.',
    input: financeActionInput(ADJUST_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...ADJUST_RESULT_PROPERTIES },
      required: Object.keys(ADJUST_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler,
    undo,
    undoCheck,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.balance !== 'string' ||
        typeof output.previousBalance !== 'string'
      ) {
        throw new Error('Finance balance adjustment output is invalid');
      }
      return output;
    },
  });
}

export async function executeBalanceAdjust({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = ADJUST_INPUT.parse(args);
  const target = await readTargetBalance({
    facade,
    userId,
    accountId: input.accountId,
    cardId: input.cardId,
    currency: input.currency,
  });
  const adjustment = await facade.adjustBalance(userId, {
    ...(input.accountId ? { accountId: input.accountId } : {}),
    ...(input.cardId ? { cardId: input.cardId } : {}),
    // La moneda del objetivo es la que se ajusta; en una tarjeta es obligatoria.
    currency: target.currency,
    // El importe ya viene validado con dos decimales y no pasa por aritmética.
    balance: toMoney(input.balance).toNumber(),
    ...(input.description ? { description: input.description } : {}),
  });
  return {
    accountId: input.accountId ?? null,
    cardId: input.cardId ?? null,
    currency: target.currency,
    previousBalance: moneyText(target.balance),
    balance: moneyText(adjustment.balance),
    adjusted: adjustment.adjusted,
    transactionId: adjustment.transaction?.id ?? null,
  };
}

/**
 * Saldo del objetivo en la moneda del ajuste. Un id ajeno responde no
 * encontrado; una tarjeta sin saldo en esa moneda rechaza el argumento.
 */
async function readTargetBalance({
  facade,
  userId,
  accountId,
  cardId,
  currency,
}: {
  facade: FinanceFacade;
  userId: string;
  accountId?: string;
  cardId?: string;
  currency?: string;
}): Promise<TargetBalance> {
  if (accountId) {
    const account = await requireOwnedAccount({ facade, userId, accountId });
    return { currency: account.currency, balance: account.balance };
  }
  if (!cardId) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'A balance adjustment needs an accountId or a cardId',
      {},
    );
  }
  const card = await requireOwnedCard({ facade, userId, cardId });
  const resolvedCurrency = currency ?? card.balances[0]?.currency;
  const balance = card.balances.find(
    (candidate) => candidate.currency === resolvedCurrency,
  );
  if (!balance) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      `Card ${card.id} has no balance in ${resolvedCurrency ?? 'that currency'}`,
      { cardId: card.id },
    );
  }
  return { currency: balance.currency, balance: balance.balance };
}

function storedAdjustment(input: AiActionUndoInput): {
  accountId?: string;
  cardId?: string;
  currency: string;
  previousBalance: string;
  appliedBalance: string;
} {
  const { accountId, cardId, currency, previousBalance } = input.payload;
  const appliedBalance = input.appliedResult?.balance;
  if (
    typeof currency !== 'string' ||
    typeof previousBalance !== 'string' ||
    typeof appliedBalance !== 'string' ||
    (!accountId && !cardId)
  ) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no balance to restore',
      {},
    );
  }
  return {
    ...(typeof accountId === 'string' ? { accountId } : {}),
    ...(typeof cardId === 'string' ? { cardId } : {}),
    currency,
    previousBalance,
    appliedBalance,
  };
}

/** Deshacer solo procede si el saldo sigue en el importe que dejó la acción. */
export function balanceAdjustUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedAdjustment(input);
    const current = await readTargetBalance({
      facade,
      userId: ctx.userId,
      ...(stored.accountId ? { accountId: stored.accountId } : {}),
      ...(stored.cardId ? { cardId: stored.cardId } : {}),
      currency: stored.currency,
    }).catch((error: unknown) => {
      if (error instanceof AiCapabilityError) {
        return null;
      }
      throw error;
    });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    return toMoney(current.balance).equals(toMoney(stored.appliedBalance))
      ? null
      : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa: deja el saldo que tenía antes de la acción. */
export function balanceAdjustUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedAdjustment(input);
    const restoredAdjustment = await facade.adjustBalance(ctx.userId, {
      ...(stored.accountId ? { accountId: stored.accountId } : {}),
      ...(stored.cardId ? { cardId: stored.cardId } : {}),
      currency: stored.currency,
      balance: toMoney(stored.previousBalance).toNumber(),
      description: 'Deshacer ajuste de saldo',
    });
    return {
      balance: moneyText(restoredAdjustment.balance),
      restored: stored.previousBalance,
    };
  };
}
