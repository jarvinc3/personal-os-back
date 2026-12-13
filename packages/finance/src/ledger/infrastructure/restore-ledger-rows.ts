import { Prisma } from '@personal-os/database';
import type { FinCardType, FinTransactionType } from '@personal-os/database';
import type { StoredMovement } from '../../shared/domain/deletion-snapshot';
import { toMoney } from '../../shared/domain/money';
import {
  statusAffectsLedger,
  type FinTransactionStatusValue,
} from '../../shared/domain/transaction-status';
import {
  applyAccountBalanceDelta,
  applyCardBalanceDelta,
  balanceEffect,
  startOfUtcDay,
} from './balance.helpers';

type TxClient = Prisma.TransactionClient;

/**
 * Applies again the balance and budget effect of movements the journal holds.
 * The rows come back as JSON, so dates and decimals are read from strings.
 *
 * Los movimientos se agrupan antes de escribir: la restauración de un producto
 * con quinientos movimientos manda una escritura por cuenta, tarjeta y
 * presupuesto, no una por fila, y lee las tarjetas y los presupuestos una sola
 * vez.
 */
export async function restoreLedgerRows(
  tx: TxClient,
  userId: string,
  movements: readonly StoredMovement[],
): Promise<void> {
  const ledgerMovements = movements.filter((movement) =>
    statusAffectsLedger(movement.status as FinTransactionStatusValue),
  );
  if (ledgerMovements.length === 0) {
    return;
  }

  const [cards, budgetSpend] = await Promise.all([
    loadCardTypes(tx, userId, ledgerMovements),
    loadBudgetSpend(tx, userId, ledgerMovements),
  ]);
  const balances = new BalanceDeltas();
  for (const movement of ledgerMovements) {
    balances.add(
      movement,
      movement.cardId ? cards.get(movement.cardId) : undefined,
    );
    budgetSpend.add(movement);
  }

  await balances.apply(tx);
  await budgetSpend.apply(tx);
}

/** Una fila de tarjeta con lo que el efecto del ledger necesita. */
type CardTypeRow = {
  id: string;
  type: FinCardType;
  accountId: string | null;
};

async function loadCardTypes(
  tx: TxClient,
  userId: string,
  movements: readonly StoredMovement[],
): Promise<Map<string, CardTypeRow>> {
  const cardIds = [
    ...new Set(
      movements
        .map((movement) => movement.cardId)
        .filter((cardId): cardId is string => Boolean(cardId)),
    ),
  ];
  if (cardIds.length === 0) {
    return new Map();
  }
  const cards = await tx.finCard.findMany({
    where: { id: { in: cardIds }, userId },
    select: { id: true, type: true, accountId: true },
  });
  return new Map(cards.map((card) => [card.id, card]));
}

/** Suma el importe al total pendiente de la clave, sin salir del decimal. */
function addTotal<K>(
  totals: Map<K, Prisma.Decimal>,
  key: K,
  amount: Prisma.Decimal,
): void {
  totals.set(key, (totals.get(key) ?? new Prisma.Decimal(0)).plus(amount));
}

/**
 * Incrementos pendientes de saldo. Dos movimientos de la misma cuenta, tarjeta
 * o moneda suman en un solo `update`, con decimales exactos.
 */
class BalanceDeltas {
  private readonly accounts = new Map<string, Prisma.Decimal>();
  private readonly cards = new Map<
    string,
    { cardId: string; currency: string; delta: Prisma.Decimal }
  >();

  add(movement: StoredMovement, card: CardTypeRow | undefined): void {
    const effect = balanceEffect({
      accountId: movement.accountId,
      cardId: movement.cardId,
      cardType: card?.type ?? null,
      derivedAccountId: card?.type === 'DEBIT' ? card.accountId : null,
      currency: movement.ledgerCurrency ?? movement.currency,
      type: movement.type as FinTransactionType,
      amount: Number(movement.ledgerAmount ?? movement.amount),
      direction: 1,
    });
    if (!effect) {
      return;
    }
    const delta = new Prisma.Decimal(effect.delta);
    if (effect.card) {
      const key = `${effect.card.cardId}\u0000${effect.card.currency}`;
      const pending = this.cards.get(key) ?? {
        cardId: effect.card.cardId,
        currency: effect.card.currency,
        delta: new Prisma.Decimal(0),
      };
      this.cards.set(key, { ...pending, delta: pending.delta.plus(delta) });
      return;
    }
    if (!effect.accountId) {
      return;
    }
    addTotal(this.accounts, effect.accountId, delta);
  }

  async apply(tx: TxClient): Promise<void> {
    for (const [accountId, delta] of this.accounts) {
      await applyAccountBalanceDelta(tx, accountId, delta);
    }
    for (const card of this.cards.values()) {
      await applyCardBalanceDelta(tx, card.cardId, card.currency, card.delta);
    }
  }
}

/** Presupuesto con las categorías que cubre, para emparejarlo en memoria. */
type BudgetSpendRow = {
  id: string;
  categoryId: string | null;
  includeChildren: boolean;
  periodStart: Date;
  periodEnd: Date;
  categories: Array<{
    categoryId: string;
    category: { parentId: string | null };
  }>;
};

/**
 * Gasto de presupuesto del snapshot. Los presupuestos se leen una vez y cada
 * movimiento suma al que le corresponde; al final hay un incremento por
 * presupuesto, no por movimiento.
 */
class BudgetSpendDeltas {
  private readonly deltas = new Map<string, Prisma.Decimal>();

  constructor(private readonly budgets: readonly BudgetSpendRow[]) {}

  add(movement: StoredMovement): void {
    if (movement.type !== 'DEBIT' || !movement.categoryId) {
      return;
    }
    const amount = toMoney(
      movement.amountBaseCurrency ?? movement.amount,
    ).abs();
    if (amount.isZero()) {
      return;
    }
    const day = startOfUtcDay(new Date(movement.transactionDate));
    for (const budget of this.budgets) {
      if (!coversCategory(budget, movement.categoryId, day)) {
        continue;
      }
      addTotal(this.deltas, budget.id, amount);
    }
  }

  async apply(tx: TxClient): Promise<void> {
    for (const [budgetId, delta] of this.deltas) {
      await tx.finBudget.update({
        where: { id: budgetId },
        data: { amountSpent: { increment: delta } },
      });
    }
  }
}

/** El mismo emparejamiento que hace `adjustBudgetSpent` en SQL. */
function coversCategory(
  budget: BudgetSpendRow,
  categoryId: string,
  day: Date,
): boolean {
  if (
    budget.periodStart.getTime() > day.getTime() ||
    budget.periodEnd.getTime() < day.getTime()
  ) {
    return false;
  }
  if (budget.categoryId === categoryId) {
    return true;
  }
  if (budget.categories.some((entry) => entry.categoryId === categoryId)) {
    return true;
  }
  return (
    budget.includeChildren &&
    budget.categories.some((entry) => entry.category.parentId === categoryId)
  );
}

async function loadBudgetSpend(
  tx: TxClient,
  userId: string,
  movements: readonly StoredMovement[],
): Promise<BudgetSpendDeltas> {
  const spendable = movements.filter(
    (movement) => movement.type === 'DEBIT' && movement.categoryId,
  );
  if (spendable.length === 0) {
    return new BudgetSpendDeltas([]);
  }
  const days = spendable.map((movement) =>
    startOfUtcDay(new Date(movement.transactionDate)).getTime(),
  );
  const firstDay = new Date(days.reduce((min, day) => Math.min(min, day)));
  const lastDay = new Date(days.reduce((max, day) => Math.max(max, day)));
  const budgets = await tx.finBudget.findMany({
    where: {
      userId,
      periodStart: { lte: lastDay },
      periodEnd: { gte: firstDay },
    },
    select: {
      id: true,
      categoryId: true,
      includeChildren: true,
      periodStart: true,
      periodEnd: true,
      categories: {
        select: { categoryId: true, category: { select: { parentId: true } } },
      },
    },
  });
  return new BudgetSpendDeltas(budgets);
}
