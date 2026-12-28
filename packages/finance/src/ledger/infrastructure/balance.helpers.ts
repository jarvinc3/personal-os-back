import { Prisma } from '@personal-os/database';
import type { FinCardType, FinTransactionType } from '@personal-os/database';
import type { LedgerTarget } from '../../shared/domain/ledger-rules';
import { syncDedicatedGoalsForAccount } from '../../planning/infrastructure/savings-goal-balance';
import {
  cardPaymentDelta,
  signedAmount,
} from '../../shared/domain/ledger-rules';

export { signedAmount } from '../../shared/domain/ledger-rules';
export type { LedgerTarget } from '../../shared/domain/ledger-rules';

type TxClient = Prisma.TransactionClient;

/** Un incremento exacto: un número de una fila o la suma ya acumulada. */
type BalanceDelta = number | Prisma.Decimal;

function isZeroDelta(delta: BalanceDelta): boolean {
  return typeof delta === 'number' ? delta === 0 : delta.isZero();
}

/** Only CONFIRMED movements should call this. */
export async function applyAccountBalanceDelta(
  tx: TxClient,
  accountId: string | null | undefined,
  delta: BalanceDelta,
): Promise<void> {
  if (!accountId || isZeroDelta(delta)) {
    return;
  }
  await tx.finAccount.update({
    where: { id: accountId },
    data: { balance: { increment: delta } },
  });
  await syncDedicatedGoalsForAccount(tx, accountId, new Date());
}

export async function applyCardBalanceDelta(
  tx: TxClient,
  cardId: string | null | undefined,
  currency: string,
  delta: BalanceDelta,
): Promise<void> {
  if (!cardId || isZeroDelta(delta)) {
    return;
  }

  await tx.finCardBalance.upsert({
    where: { cardId_currency: { cardId, currency } },
    create: { cardId, currency, balance: delta },
    update: { balance: { increment: delta } },
  });
}

/**
 * Apply balance side-effects for a transaction using ledger amount/currency.
 */
export async function applyBalanceForTransaction(
  tx: TxClient,
  params: {
    accountId?: string | null;
    cardId?: string | null;
    cardType?: FinCardType | null;
    derivedAccountId?: string | null;
    /** Ledger currency for card balance rows */
    currency: string;
    type: FinTransactionType;
    /** Ledger amount (not original) */
    amount: number;
    direction?: 1 | -1;
  },
): Promise<void> {
  const effect = balanceEffect(params);
  if (!effect) {
    return;
  }
  await applyBalanceEffect(tx, effect);
}

/** El destino y el monto que una fila del ledger mueve. */
export type BalanceEffect = {
  accountId?: string;
  card?: { cardId: string; currency: string };
  delta: number;
};

export function balanceEffect(params: {
  accountId?: string | null;
  cardId?: string | null;
  cardType?: FinCardType | null;
  derivedAccountId?: string | null;
  currency: string;
  type: FinTransactionType;
  amount: number;
  direction?: 1 | -1;
}): BalanceEffect | null {
  const direction = params.direction ?? 1;
  const delta =
    params.type === 'CARD_PAYMENT'
      ? cardPaymentDelta(params.amount, Boolean(params.cardId)) * direction
      : signedAmount(params.type, params.amount) * direction;
  const card = params.cardId
    ? { cardId: params.cardId, currency: params.currency }
    : null;

  if (params.type === 'CARD_PAYMENT' || params.type === 'ADJUSTMENT') {
    return card ? { card, delta } : accountEffect(params.accountId, delta);
  }
  if (card) {
    return params.cardType === 'CREDIT'
      ? { card, delta }
      : accountEffect(params.derivedAccountId, delta);
  }
  return accountEffect(params.accountId, delta);
}

function accountEffect(
  accountId: string | null | undefined,
  delta: number,
): BalanceEffect | null {
  return accountId ? { accountId, delta } : null;
}

async function applyBalanceEffect(
  tx: TxClient,
  effect: BalanceEffect,
): Promise<void> {
  if (effect.card) {
    await applyCardBalanceDelta(
      tx,
      effect.card.cardId,
      effect.card.currency,
      effect.delta,
    );
    return;
  }
  await applyAccountBalanceDelta(tx, effect.accountId, effect.delta);
}

export async function adjustBudgetSpent(
  tx: TxClient,
  params: {
    userId: string;
    categoryId: string | null | undefined;
    type: FinTransactionType;
    amountBaseCurrency: number;
    transactionDate: Date;
    direction?: 1 | -1;
  },
): Promise<
  Array<{
    budgetId: string;
    amountSpent: number;
    amountLimit: number;
    alertThresholdPct: number;
  }>
> {
  if (params.type !== 'DEBIT' || !params.categoryId) {
    return [];
  }

  const direction = params.direction ?? 1;
  const delta = Math.abs(params.amountBaseCurrency) * direction;
  if (delta === 0) {
    return [];
  }

  const dateOnly = startOfUtcDay(params.transactionDate);

  const budgets = await tx.finBudget.findMany({
    where: {
      userId: params.userId,
      periodStart: { lte: dateOnly },
      periodEnd: { gte: dateOnly },
      OR: [
        { categoryId: params.categoryId },
        { categories: { some: { categoryId: params.categoryId } } },
        {
          includeChildren: true,
          categories: {
            some: { category: { parentId: params.categoryId } },
          },
        },
      ],
    },
  });

  const crossed: Array<{
    budgetId: string;
    amountSpent: number;
    amountLimit: number;
    alertThresholdPct: number;
  }> = [];

  for (const budget of budgets) {
    const updated = await tx.finBudget.update({
      where: { id: budget.id },
      data: { amountSpent: { increment: delta } },
    });
    crossed.push({
      budgetId: updated.id,
      amountSpent: Number(updated.amountSpent),
      amountLimit: Number(updated.amountLimit),
      alertThresholdPct: Number(updated.alertThresholdPct),
    });
  }

  return crossed;
}

/** El día calendario de un movimiento, en UTC como lo guarda la base. */
export function startOfUtcDay(date: Date): Date {
  const day = new Date(date);
  day.setUTCHours(0, 0, 0, 0);
  return day;
}

export async function resolveLedgerTarget(
  tx: TxClient,
  userId: string,
  accountId?: string | null,
  cardId?: string | null,
): Promise<LedgerTarget | null> {
  const hasAccount = Boolean(accountId);
  const hasCard = Boolean(cardId);
  if (hasAccount === hasCard) {
    return null;
  }

  if (hasAccount && accountId) {
    const account = await tx.finAccount.findFirst({
      where: { id: accountId, userId },
    });
    if (!account) {
      return null;
    }
    return {
      accountId: account.id,
      cardId: null,
      cardType: null,
      derivedAccountId: null,
      currencyHint: account.currency,
    };
  }

  if (hasCard && cardId) {
    const card = await tx.finCard.findFirst({
      where: { id: cardId, userId },
    });
    if (!card) {
      return null;
    }
    if (card.type === 'DEBIT' && !card.accountId) {
      return null;
    }
    if (card.type === 'CREDIT' && card.accountId) {
      return null;
    }

    return {
      accountId: null,
      cardId: card.id,
      cardType: card.type,
      derivedAccountId: card.type === 'DEBIT' ? card.accountId : null,
      currencyHint: null,
    };
  }

  return null;
}
