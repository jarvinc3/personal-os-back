import { Injectable } from '@nestjs/common';
import type { Prisma } from '@personal-os/database';
import { PrismaService } from '@personal-os/database';
import {
  DELETION_IMPACT_KIND,
  type DeletionImpact,
  type DeletionImpactKind,
  type DeletionImpactSample,
} from '../domain/deletion-impact';

/** Tope de registros que la vista previa enumera; el total va aparte. */
const SAMPLE_LIMIT = 10;

type DeletionRef = { userId: string; kind: DeletionImpactKind; id: string };

type ImpactCounts = DeletionImpact['counts'];

const NO_COUNTS: ImpactCounts = {
  accounts: 0,
  cards: 0,
  loans: 0,
  transactions: 0,
  installments: 0,
};

const MOVEMENT_SELECT = {
  merchant: true,
  description: true,
  amount: true,
  currency: true,
  transactionDate: true,
} as const;

/**
 * Lee lo que un borrado de Finanzas se llevaría, con las mismas reglas de
 * cascada que el `DELETE` real: una cuenta arrastra sus tarjetas de débito y sus
 * movimientos, una institución sus cuentas, tarjetas y préstamos, y un préstamo
 * sus cuotas. No borra nada.
 */
@Injectable()
export class DeletionImpactService {
  constructor(private readonly prisma: PrismaService) {}

  async describe(ref: DeletionRef): Promise<DeletionImpact | null> {
    switch (ref.kind) {
      case DELETION_IMPACT_KIND.account:
        return this.forAccount(ref);
      case DELETION_IMPACT_KIND.card:
        return this.forCard(ref);
      case DELETION_IMPACT_KIND.institution:
        return this.forInstitution(ref);
      case DELETION_IMPACT_KIND.loan:
        return this.forLoan(ref);
      case DELETION_IMPACT_KIND.transaction:
        return this.forTransaction(ref);
      case DELETION_IMPACT_KIND.category:
        return this.forCategory(ref);
      case DELETION_IMPACT_KIND.budget:
        return this.forBudget(ref);
      case DELETION_IMPACT_KIND.merchant:
        return this.forMerchant(ref);
      case DELETION_IMPACT_KIND.receivable:
        return this.forReceivable(ref);
      case DELETION_IMPACT_KIND.savingsGoal:
        return this.forSavingsGoal(ref);
    }
  }

  private async forAccount(ref: DeletionRef): Promise<DeletionImpact | null> {
    const account = await this.prisma.finAccount.findFirst({
      where: { id: ref.id, userId: ref.userId },
      select: { name: true },
    });
    if (!account) {
      return null;
    }
    const where = { userId: ref.userId, accountId: ref.id };
    const [cards, transactions, samples] = await Promise.all([
      this.prisma.finCard.count({ where }),
      this.prisma.finTransaction.count({ where }),
      this.movementSamples(where),
    ]);
    return {
      kind: ref.kind,
      id: ref.id,
      name: account.name,
      counts: { ...NO_COUNTS, cards, transactions },
      samples,
    };
  }

  private async forCard(ref: DeletionRef): Promise<DeletionImpact | null> {
    const card = await this.prisma.finCard.findFirst({
      where: { id: ref.id, userId: ref.userId },
      select: { name: true },
    });
    if (!card) {
      return null;
    }
    const where = { userId: ref.userId, cardId: ref.id };
    const [transactions, samples] = await Promise.all([
      this.prisma.finTransaction.count({ where }),
      this.movementSamples(where),
    ]);
    return {
      kind: ref.kind,
      id: ref.id,
      name: card.name,
      counts: { ...NO_COUNTS, transactions },
      samples,
    };
  }

  private async forInstitution(
    ref: DeletionRef,
  ): Promise<DeletionImpact | null> {
    const institution = await this.prisma.finInstitution.findFirst({
      where: { id: ref.id, userId: ref.userId },
      select: { name: true },
    });
    if (!institution) {
      return null;
    }
    const [accounts, cards, loans] = await Promise.all([
      this.prisma.finAccount.findMany({
        where: { userId: ref.userId, institutionId: ref.id },
        select: { id: true },
      }),
      this.prisma.finCard.findMany({
        where: { userId: ref.userId, institutionId: ref.id },
        select: { id: true },
      }),
      this.prisma.finLoan.count({
        where: { userId: ref.userId, institutionId: ref.id },
      }),
    ]);
    const movements = await this.institutionMovements(ref.userId, {
      accountIds: accounts.map((row) => row.id),
      cardIds: cards.map((row) => row.id),
    });
    return {
      kind: ref.kind,
      id: ref.id,
      name: institution.name,
      counts: {
        ...NO_COUNTS,
        accounts: accounts.length,
        cards: cards.length,
        loans,
        transactions: movements.count,
      },
      samples: movements.samples,
    };
  }

  private async forLoan(ref: DeletionRef): Promise<DeletionImpact | null> {
    const loan = await this.prisma.finLoan.findFirst({
      where: { id: ref.id, userId: ref.userId },
      select: { lenderName: true },
    });
    if (!loan) {
      return null;
    }
    const installments = await this.prisma.finLoanInstallment.count({
      where: { loanId: ref.id },
    });
    return {
      kind: ref.kind,
      id: ref.id,
      name: loan.lenderName,
      counts: { ...NO_COUNTS, installments },
      samples: [],
    };
  }

  private async forTransaction(
    ref: DeletionRef,
  ): Promise<DeletionImpact | null> {
    const movement = await this.prisma.finTransaction.findFirst({
      where: { id: ref.id, userId: ref.userId },
      select: MOVEMENT_SELECT,
    });
    if (!movement) {
      return null;
    }
    return {
      kind: ref.kind,
      id: ref.id,
      name: movementLabel(movement),
      counts: NO_COUNTS,
      samples: [movementSample(movement)],
    };
  }

  private async forCategory(ref: DeletionRef): Promise<DeletionImpact | null> {
    const category = await this.prisma.finCategory.findFirst({
      where: { id: ref.id, userId: ref.userId, isSystem: false },
      select: { name: true },
    });
    if (!category) {
      return null;
    }
    const children = await this.prisma.finCategory.findMany({
      where: { userId: ref.userId, parentId: ref.id },
      select: { id: true },
    });
    const categoryIds = [ref.id, ...children.map((child) => child.id)];
    const [budgets, transactions, samples] = await Promise.all([
      this.prisma.finBudget.findMany({
        where: { userId: ref.userId, categoryId: { in: categoryIds } },
        select: { alerts: { select: { id: true } } },
      }),
      this.prisma.finTransaction.count({
        where: { userId: ref.userId, categoryId: { in: categoryIds } },
      }),
      this.movementSamples({
        userId: ref.userId,
        categoryId: { in: categoryIds },
      }),
    ]);
    return {
      kind: ref.kind,
      id: ref.id,
      name: category.name,
      counts: {
        ...NO_COUNTS,
        categories: children.length,
        budgets: budgets.length,
        budgetAlerts: budgets.reduce(
          (total, budget) => total + budget.alerts.length,
          0,
        ),
        transactions,
      },
      samples,
    };
  }

  private async forBudget(ref: DeletionRef): Promise<DeletionImpact | null> {
    const budget = await this.prisma.finBudget.findFirst({
      where: { id: ref.id, userId: ref.userId },
      select: {
        name: true,
        category: { select: { name: true } },
        categories: { select: { category: { select: { name: true } } } },
        _count: { select: { alerts: true, categories: true } },
      },
    });
    if (!budget) {
      return null;
    }
    const name =
      budget.name?.trim() ||
      budget.category?.name ||
      budget.categories[0]?.category.name ||
      'Presupuesto';
    return {
      kind: ref.kind,
      id: ref.id,
      name,
      counts: {
        ...NO_COUNTS,
        categories: budget._count.categories,
        budgetAlerts: budget._count.alerts,
      },
      samples: [],
    };
  }

  private async forMerchant(ref: DeletionRef): Promise<DeletionImpact | null> {
    const merchant = await this.prisma.finMerchant.findFirst({
      where: { id: ref.id, userId: ref.userId },
      select: { name: true },
    });
    if (!merchant) {
      return null;
    }
    const [aliases, transactions, patterns, dismissals, samples] =
      await Promise.all([
        this.prisma.finMerchantAlias.count({
          where: { userId: ref.userId, merchantId: ref.id },
        }),
        this.prisma.finTransaction.count({
          where: { userId: ref.userId, merchantId: ref.id },
        }),
        this.prisma.finRecurringPattern.count({
          where: { userId: ref.userId, merchantId: ref.id },
        }),
        this.prisma.finMerchantDuplicateDismissal.count({
          where: {
            userId: ref.userId,
            OR: [{ merchantId: ref.id }, { otherMerchantId: ref.id }],
          },
        }),
        this.movementSamples({ userId: ref.userId, merchantId: ref.id }),
      ]);
    return {
      kind: ref.kind,
      id: ref.id,
      name: merchant.name,
      counts: {
        ...NO_COUNTS,
        aliases,
        transactions,
        patterns,
        dismissals,
      },
      samples,
    };
  }

  private async forReceivable(
    ref: DeletionRef,
  ): Promise<DeletionImpact | null> {
    const receivable = await this.prisma.finReceivable.findFirst({
      where: { id: ref.id, userId: ref.userId },
      select: { debtorName: true, currency: true },
    });
    if (!receivable) {
      return null;
    }
    const [payments, rows] = await Promise.all([
      this.prisma.finReceivablePayment.count({
        where: { receivableId: ref.id },
      }),
      this.prisma.finReceivablePayment.findMany({
        where: { receivableId: ref.id },
        orderBy: { paidAt: 'desc' },
        take: SAMPLE_LIMIT,
        select: { amount: true, paidAt: true },
      }),
    ]);
    return {
      kind: ref.kind,
      id: ref.id,
      name: receivable.debtorName,
      counts: { ...NO_COUNTS, payments },
      samples: rows.map((payment) => ({
        label: 'Pago',
        detail: `${receivable.currency} ${Number(payment.amount).toFixed(2)} · ${payment.paidAt.toISOString().slice(0, 10)}`,
      })),
    };
  }

  private async forSavingsGoal(
    ref: DeletionRef,
  ): Promise<DeletionImpact | null> {
    const goal = await this.prisma.finSavingsGoal.findFirst({
      where: { id: ref.id, userId: ref.userId },
      select: { name: true, currency: true },
    });
    if (!goal) {
      return null;
    }
    const [contributions, rows] = await Promise.all([
      this.prisma.finSavingsGoalContribution.count({
        where: { goalId: ref.id },
      }),
      this.prisma.finSavingsGoalContribution.findMany({
        where: { goalId: ref.id },
        orderBy: { contributedAt: 'desc' },
        take: SAMPLE_LIMIT,
        select: { amount: true, kind: true, contributedAt: true },
      }),
    ]);
    return {
      kind: ref.kind,
      id: ref.id,
      name: goal.name,
      counts: { ...NO_COUNTS, contributions },
      samples: rows.map((contribution) => ({
        label: contribution.kind === 'WITHDRAWAL' ? 'Retiro' : 'Aporte',
        detail: `${goal.currency} ${Number(contribution.amount).toFixed(2)} · ${contribution.contributedAt.toISOString().slice(0, 10)}`,
      })),
    };
  }

  /** Movimientos de una institución: los de sus cuentas y los de sus tarjetas. */
  private async institutionMovements(
    userId: string,
    ids: { accountIds: readonly string[]; cardIds: readonly string[] },
  ): Promise<{ count: number; samples: DeletionImpactSample[] }> {
    if (ids.accountIds.length === 0 && ids.cardIds.length === 0) {
      return { count: 0, samples: [] };
    }
    const where = {
      userId,
      OR: [
        ...(ids.accountIds.length > 0
          ? [{ accountId: { in: [...ids.accountIds] } }]
          : []),
        ...(ids.cardIds.length > 0
          ? [{ cardId: { in: [...ids.cardIds] } }]
          : []),
      ],
    };
    const [count, rows] = await Promise.all([
      this.prisma.finTransaction.count({ where }),
      this.prisma.finTransaction.findMany({
        where,
        orderBy: { transactionDate: 'desc' },
        take: SAMPLE_LIMIT,
        select: MOVEMENT_SELECT,
      }),
    ]);
    return { count, samples: rows.map(movementSample) };
  }

  private async movementSamples(
    where: Prisma.FinTransactionWhereInput,
  ): Promise<DeletionImpactSample[]> {
    const rows = await this.prisma.finTransaction.findMany({
      where,
      orderBy: { transactionDate: 'desc' },
      take: SAMPLE_LIMIT,
      select: MOVEMENT_SELECT,
    });
    return rows.map(movementSample);
  }
}

type MovementRow = {
  merchant: string | null;
  description: string | null;
  amount: unknown;
  currency: string;
  transactionDate: Date;
};

/** El nombre del movimiento para la tarjeta: el comercio o la descripción. */
function movementLabel(row: MovementRow): string {
  return row.merchant?.trim() || row.description?.trim() || 'Movimiento';
}

function movementSample(row: MovementRow): DeletionImpactSample {
  const amount = String(row.amount);
  const day = row.transactionDate.toISOString().slice(0, 10);
  return {
    label: movementLabel(row),
    detail: `${row.currency} ${amount} · ${day}`,
  };
}
