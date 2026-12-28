import { Prisma } from '@personal-os/database';
import {
  applySavingsGoalBalance,
  syncDedicatedGoalsForAccount,
} from './savings-goal-balance';

function goal(overrides: Record<string, unknown> = {}) {
  return {
    id: 'goal-1',
    targetAmount: new Prisma.Decimal('1000.00'),
    currentAmount: new Prisma.Decimal('0.00'),
    mode: 'DEDICATED',
    accountId: 'acc-1',
    completedAt: null,
    spendReducesProgress: true,
    ...overrides,
  };
}

function setupBalanceTx(goalRow: Record<string, unknown>, balance = '600.00') {
  const tx = {
    finSavingsGoal: {
      findUniqueOrThrow: jest.fn().mockResolvedValue(goalRow),
      update: jest.fn().mockResolvedValue({}),
    },
    finSavingsGoalContribution: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    finAccount: {
      findFirst: jest.fn().mockResolvedValue({
        balance: new Prisma.Decimal(balance),
      }),
    },
  };
  return tx;
}

describe('applySavingsGoalBalance', () => {
  const now = new Date('2026-12-28T12:00:00.000Z');

  it('takes a dedicated goal balance from its linked account and ignores contributions', async () => {
    const tx = setupBalanceTx(goal(), '600.00');

    await applySavingsGoalBalance(tx as never, 'goal-1', now);

    expect(tx.finSavingsGoalContribution.findMany).not.toHaveBeenCalled();
    expect(tx.finSavingsGoal.update).toHaveBeenCalledWith({
      where: { id: 'goal-1' },
      data: {
        currentAmount: 600,
        isCompleted: false,
        completedAt: null,
      },
    });
  });

  it('completes a dedicated goal when the account balance reaches the target', async () => {
    const tx = setupBalanceTx(goal(), '1200.00');

    await applySavingsGoalBalance(tx as never, 'goal-1', now);

    expect(tx.finSavingsGoal.update).toHaveBeenCalledWith({
      where: { id: 'goal-1' },
      data: {
        currentAmount: 1200,
        isCompleted: true,
        completedAt: now,
      },
    });
  });

  it('keeps the original completion date while the dedicated goal stays completed', async () => {
    const completedAt = new Date('2026-12-10T12:00:00.000Z');
    const tx = setupBalanceTx(goal({ completedAt }), '1200.00');

    await applySavingsGoalBalance(tx as never, 'goal-1', now);

    expect(tx.finSavingsGoal.update).toHaveBeenCalledWith({
      where: { id: 'goal-1' },
      data: {
        currentAmount: 1200,
        isCompleted: true,
        completedAt,
      },
    });
  });

  it('clears completion when the account balance drops below the target', async () => {
    const tx = setupBalanceTx(
      goal({ completedAt: new Date('2026-12-10T12:00:00.000Z') }),
      '700.00',
    );

    await applySavingsGoalBalance(tx as never, 'goal-1', now);

    expect(tx.finSavingsGoal.update).toHaveBeenCalledWith({
      where: { id: 'goal-1' },
      data: {
        currentAmount: 700,
        isCompleted: false,
        completedAt: null,
      },
    });
  });

  it('keeps using contributions for an EARMARK goal', async () => {
    const tx = setupBalanceTx(goal({ mode: 'EARMARK' }));
    tx.finSavingsGoalContribution.findMany.mockResolvedValue([
      { amount: new Prisma.Decimal('250.00'), kind: 'CONTRIBUTION' },
    ]);

    await applySavingsGoalBalance(tx as never, 'goal-1', now);

    expect(tx.finAccount.findFirst).not.toHaveBeenCalled();
    expect(tx.finSavingsGoal.update).toHaveBeenCalledWith({
      where: { id: 'goal-1' },
      data: {
        currentAmount: 250,
        isCompleted: false,
        completedAt: null,
      },
    });
  });
});

describe('syncDedicatedGoalsForAccount', () => {
  it('recomputes every dedicated goal linked to the account', async () => {
    const now = new Date('2026-12-28T12:00:00.000Z');
    const tx = {
      finSavingsGoal: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'goal-1' }, { id: 'goal-2' }]),
        findUniqueOrThrow: jest.fn().mockImplementation(({ where }) =>
          Promise.resolve(
            goal({
              id: where.id,
              targetAmount: new Prisma.Decimal('1000.00'),
            }),
          ),
        ),
        update: jest.fn().mockResolvedValue({}),
      },
      finAccount: {
        findFirst: jest.fn().mockResolvedValue({
          balance: new Prisma.Decimal('300.00'),
        }),
      },
    };

    await syncDedicatedGoalsForAccount(tx as never, 'acc-1', now);

    expect(tx.finSavingsGoal.findMany).toHaveBeenCalledWith({
      where: { accountId: 'acc-1', mode: 'DEDICATED' },
      select: { id: true },
    });
    expect(tx.finSavingsGoal.update).toHaveBeenCalledTimes(2);
  });
});
