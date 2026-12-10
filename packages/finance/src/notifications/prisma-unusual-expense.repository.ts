import { Injectable } from '@nestjs/common';
import { PrismaService, type Prisma } from '@personal-os/database';
import { subMonths } from 'date-fns';
import { toMoney, type MoneyLike } from '../shared/domain/money';
import { UNUSUAL_EXPENSE_HISTORY_MONTHS } from './unusual-expense';

/**
 * Gasto que se compara con su categoría. El filtro deja fuera transferencias,
 * pagos de tarjeta, ajustes y movimientos sin categoría: solo un `DEBIT`
 * confirmado y suelto es un gasto.
 */
export const EXPENSE_TRANSACTION_FILTER = {
  type: 'DEBIT',
  status: 'CONFIRMED',
  transferGroupId: null,
  legRole: null,
} satisfies Prisma.FinTransactionWhereInput;

/** Lo que el aviso necesita del gasto evaluado. */
export type UnusualExpenseSample = {
  transactionId: string;
  categoryId: string;
  categoryName: string;
  amountBaseCurrency: number;
  transactionDate: Date;
};

type PreviousAmountsInput = {
  userId: string;
  categoryId: string;
  transactionId: string;
  transactionDate: Date;
};

const EXPENSE_SELECT = {
  id: true,
  categoryId: true,
  transactionDate: true,
  amountBaseCurrency: true,
  category: { select: { name: true } },
} satisfies Prisma.FinTransactionSelect;

@Injectable()
export class PrismaUnusualExpenseRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** El gasto evaluado, o `null` si no es un gasto que se compare. */
  async findExpense(
    userId: string,
    transactionId: string,
  ): Promise<UnusualExpenseSample | null> {
    const row = await this.prisma.finTransaction.findFirst({
      where: {
        ...EXPENSE_TRANSACTION_FILTER,
        id: transactionId,
        userId,
        categoryId: { not: null },
      },
      select: EXPENSE_SELECT,
    });
    if (!row?.categoryId || !row.category) {
      return null;
    }
    return {
      transactionId: row.id,
      categoryId: row.categoryId,
      categoryName: row.category.name,
      amountBaseCurrency: amountOf(row.amountBaseCurrency),
      transactionDate: row.transactionDate,
    };
  }

  /** Montos del historial de la categoría en la ventana, sin el gasto evaluado. */
  async previousAmounts({
    userId,
    categoryId,
    transactionId,
    transactionDate,
  }: PreviousAmountsInput): Promise<number[]> {
    const rows = await this.prisma.finTransaction.findMany({
      where: {
        ...EXPENSE_TRANSACTION_FILTER,
        userId,
        categoryId,
        id: { not: transactionId },
        transactionDate: {
          gte: subMonths(transactionDate, UNUSUAL_EXPENSE_HISTORY_MONTHS),
          lte: transactionDate,
        },
      },
      select: { amountBaseCurrency: true },
    });
    return rows.map((row) => amountOf(row.amountBaseCurrency));
  }
}

function amountOf(value: MoneyLike): number {
  return toMoney(value).toNumber();
}
