import type { FinanceOwnershipService } from '../../shared/application/finance-ownership.service';
import type { PlanningSavingsGoalRepository } from '../infrastructure/planning-savings-goal.repository';
import { PlanningSavingsGoals } from './planning-savings-goals';

function existingGoal(overrides: Record<string, unknown> = {}) {
  return {
    id: 'goal-1',
    name: 'Viaje',
    targetAmount: '5000',
    currentAmount: '800',
    currency: 'DOP',
    accountId: 'acc-1',
    mode: 'EARMARK',
    ...overrides,
  };
}

type GoalRow = {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  targetAmount: string;
  currentAmount: string;
  currency: string;
  targetDate: Date | null;
  accountId: string | null;
  mode: 'EARMARK' | 'DEDICATED';
  spendReducesProgress: boolean;
  isCompleted: boolean;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function goalRow(overrides: Partial<GoalRow> = {}): GoalRow {
  return {
    id: 'goal-1',
    userId: 'user-1',
    name: 'Alcanza',
    description: null,
    targetAmount: '1000.00',
    currentAmount: '500.00',
    currency: 'DOP',
    targetDate: null,
    accountId: 'acc-1',
    mode: 'DEDICATED',
    spendReducesProgress: true,
    isCompleted: false,
    completedAt: null,
    createdAt: new Date('2026-12-01T12:00:00.000Z'),
    updatedAt: new Date('2026-12-01T12:00:00.000Z'),
    ...overrides,
  };
}

function setup(options: {
  balance?: number;
  earmarked?: number;
  currency?: string;
  existing?: Record<string, unknown> | null;
}) {
  const existing = 'existing' in options ? options.existing : existingGoal();
  const repo = {
    findSavingsGoal: jest.fn().mockResolvedValue(existing),
    createSavingsGoal: jest.fn().mockResolvedValue(
      existingGoal({
        id: 'goal-new',
        currentAmount: String(options.earmarked ?? 0),
      }),
    ),
    updateSavingsGoal: jest.fn().mockResolvedValue(undefined),
    listSavingsGoalsByAccount: jest.fn().mockResolvedValue([]),
    sumEarmarkedByAccount: jest.fn().mockResolvedValue(options.earmarked ?? 0),
  };
  const ownership = {
    assertAccountOwned: jest
      .fn()
      .mockImplementation((_userId: string, accountId: string) =>
        Promise.resolve({
          id: accountId,
          type: 'INVESTMENT',
          balance: options.balance ?? 1000,
          currency: options.currency ?? 'DOP',
          isActive: true,
        }),
      ),
  };
  const goals = new PlanningSavingsGoals(
    repo as unknown as PlanningSavingsGoalRepository,
    ownership as unknown as FinanceOwnershipService,
  );
  return { repo, ownership, goals };
}

const NOW = new Date('2026-12-28T12:00:00.000Z');

describe('PlanningSavingsGoals free balance', () => {
  it('rejects creating an EARMARK goal with an opening amount over the free balance', async () => {
    const { repo, goals } = setup({ balance: 1000, earmarked: 0 });

    await expect(
      goals.createSavingsGoal(
        'user-1',
        {
          name: 'Viaje',
          targetAmount: 5000,
          accountId: 'acc-1',
          currentAmount: 1500,
        },
        NOW,
      ),
    ).rejects.toMatchObject({ response: { code: 'EARMARK_EXCEEDS_BALANCE' } });
    expect(repo.createSavingsGoal).not.toHaveBeenCalled();
  });

  it('rejects creating an EARMARK goal when other goals already claim part of the balance', async () => {
    const { repo, goals } = setup({ balance: 1000, earmarked: 400 });

    await expect(
      goals.createSavingsGoal(
        'user-1',
        {
          name: 'Moto',
          targetAmount: 5000,
          accountId: 'acc-1',
          currentAmount: 700,
        },
        NOW,
      ),
    ).rejects.toMatchObject({ response: { code: 'EARMARK_EXCEEDS_BALANCE' } });
    expect(repo.createSavingsGoal).not.toHaveBeenCalled();
  });

  it('allows creating an EARMARK goal with an opening amount equal to the free balance', async () => {
    const { repo, goals } = setup({ balance: 1000, earmarked: 400 });

    await goals.createSavingsGoal(
      'user-1',
      {
        name: 'Moto',
        targetAmount: 5000,
        accountId: 'acc-1',
        currentAmount: 600,
      },
      NOW,
    );

    expect(repo.createSavingsGoal).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        openingAmount: 600,
        data: expect.objectContaining({ mode: 'EARMARK' }),
      }),
    );
  });

  it('applies the rounding tolerance to the opening amount', async () => {
    const allowed = setup({ balance: 1000 });
    await expect(
      allowed.goals.createSavingsGoal(
        'user-1',
        {
          name: 'Viaje',
          targetAmount: 5000,
          accountId: 'acc-1',
          currentAmount: 1000.005,
        },
        NOW,
      ),
    ).resolves.toMatchObject({ id: 'goal-new' });

    const rejected = setup({ balance: 1000 });
    await expect(
      rejected.goals.createSavingsGoal(
        'user-1',
        {
          name: 'Viaje',
          targetAmount: 5000,
          accountId: 'acc-1',
          currentAmount: 1000.01,
        },
        NOW,
      ),
    ).rejects.toMatchObject({ response: { code: 'EARMARK_EXCEEDS_BALANCE' } });
  });

  it('does not validate free balance for a DEDICATED goal', async () => {
    const { repo, goals } = setup({ balance: 1000 });

    await goals.createSavingsGoal(
      'user-1',
      {
        name: 'Viaje',
        targetAmount: 5000,
        accountId: 'acc-1',
        mode: 'DEDICATED',
        currentAmount: 5000,
      },
      NOW,
    );

    expect(repo.createSavingsGoal).toHaveBeenCalled();
    expect(repo.sumEarmarkedByAccount).not.toHaveBeenCalled();
  });

  it('does not validate free balance when the opening amount is zero', async () => {
    const { repo, goals } = setup({ balance: 1000, earmarked: 5000 });

    await goals.createSavingsGoal(
      'user-1',
      {
        name: 'Viaje',
        targetAmount: 5000,
        accountId: 'acc-1',
        currentAmount: 0,
      },
      NOW,
    );

    expect(repo.createSavingsGoal).toHaveBeenCalled();
    expect(repo.sumEarmarkedByAccount).not.toHaveBeenCalled();
  });

  it('rejects changing the account when the destination free balance is lower than the goal balance', async () => {
    const { repo, goals } = setup({ balance: 700 });

    await expect(
      goals.updateSavingsGoal('user-1', 'goal-1', { accountId: 'acc-2' }, NOW),
    ).rejects.toMatchObject({ response: { code: 'EARMARK_EXCEEDS_BALANCE' } });
    expect(repo.updateSavingsGoal).not.toHaveBeenCalled();
  });

  it('rejects changing the account when other goals already claim part of the destination balance', async () => {
    const { repo, goals } = setup({ balance: 1000, earmarked: 300 });

    await expect(
      goals.updateSavingsGoal('user-1', 'goal-1', { accountId: 'acc-2' }, NOW),
    ).rejects.toMatchObject({ response: { code: 'EARMARK_EXCEEDS_BALANCE' } });
    expect(repo.updateSavingsGoal).not.toHaveBeenCalled();
  });

  it('allows changing the account when the destination free balance covers the goal balance', async () => {
    const { repo, goals } = setup({ balance: 1000, earmarked: 200 });

    await goals.updateSavingsGoal(
      'user-1',
      'goal-1',
      { accountId: 'acc-2' },
      NOW,
    );

    expect(repo.updateSavingsGoal).toHaveBeenCalledWith('user-1', 'goal-1', {
      data: { accountId: 'acc-2' },
      now: NOW,
    });
  });

  it('allows changing the account of a goal without money even when the destination has zero balance', async () => {
    const { repo, goals } = setup({
      balance: 0,
      existing: existingGoal({ currentAmount: '0' }),
    });

    await goals.updateSavingsGoal(
      'user-1',
      'goal-1',
      { accountId: 'acc-2' },
      NOW,
    );

    expect(repo.updateSavingsGoal).toHaveBeenCalled();
    expect(repo.sumEarmarkedByAccount).not.toHaveBeenCalled();
  });

  it('does not check free balance when the PATCH does not change the account', async () => {
    const { repo, goals } = setup({ balance: 0 });

    await goals.updateSavingsGoal('user-1', 'goal-1', { name: 'Japón' }, NOW);

    expect(repo.updateSavingsGoal).toHaveBeenCalledWith('user-1', 'goal-1', {
      data: { name: 'Japón' },
      now: NOW,
    });
    expect(repo.sumEarmarkedByAccount).not.toHaveBeenCalled();
  });

  it('does not check free balance when the PATCH repeats the current account', async () => {
    const { repo, goals } = setup({ balance: 0 });

    await goals.updateSavingsGoal(
      'user-1',
      'goal-1',
      { accountId: 'acc-1' },
      NOW,
    );

    expect(repo.updateSavingsGoal).toHaveBeenCalled();
    expect(repo.sumEarmarkedByAccount).not.toHaveBeenCalled();
  });

  it('does not check free balance when changing the account of a DEDICATED goal', async () => {
    const { repo, goals } = setup({
      balance: 0,
      existing: existingGoal({ mode: 'DEDICATED' }),
    });

    await goals.updateSavingsGoal(
      'user-1',
      'goal-1',
      { accountId: 'acc-2' },
      NOW,
    );

    expect(repo.updateSavingsGoal).toHaveBeenCalled();
    expect(repo.sumEarmarkedByAccount).not.toHaveBeenCalled();
  });

  it('validates free balance when linking a goal that has no account yet', async () => {
    const { repo, goals } = setup({
      balance: 400,
      existing: existingGoal({ accountId: null, currentAmount: '500' }),
    });

    await expect(
      goals.updateSavingsGoal('user-1', 'goal-1', { accountId: 'acc-2' }, NOW),
    ).rejects.toMatchObject({ response: { code: 'EARMARK_EXCEEDS_BALANCE' } });
    expect(repo.updateSavingsGoal).not.toHaveBeenCalled();
  });

  it('links a goal without account when the destination has enough free balance', async () => {
    const { repo, goals } = setup({
      balance: 500,
      existing: existingGoal({ accountId: null, currentAmount: '500' }),
    });

    await goals.updateSavingsGoal(
      'user-1',
      'goal-1',
      { accountId: 'acc-2' },
      NOW,
    );

    expect(repo.updateSavingsGoal).toHaveBeenCalledWith('user-1', 'goal-1', {
      data: { accountId: 'acc-2' },
      now: NOW,
    });
  });
});

function setupDedicated(
  overrides: {
    account?: { id: string; type: string; currency: string };
    goals?: Array<{ id: string; mode: 'EARMARK' | 'DEDICATED' }>;
    existing?: Partial<GoalRow>;
  } = {},
) {
  const repo = {
    listSavingsGoalsByAccount: jest
      .fn()
      .mockResolvedValue(overrides.goals ?? []),
    sumEarmarkedByAccount: jest.fn().mockResolvedValue(0),
    createSavingsGoal: jest.fn().mockResolvedValue(goalRow()),
    findSavingsGoal: jest.fn().mockResolvedValue(goalRow(overrides.existing)),
    updateSavingsGoal: jest.fn().mockResolvedValue(undefined),
    deleteSavingsGoal: jest.fn().mockResolvedValue({ count: 1 }),
    restoreSavingsGoal: jest.fn().mockResolvedValue({ count: 1 }),
    listSavingsGoalContributions: jest.fn().mockResolvedValue([]),
    listDedicatedGoalAdjustments: jest.fn().mockResolvedValue([]),
  };
  const ownership = {
    assertAccountOwned:
      typeof overrides.account === 'undefined'
        ? jest.fn().mockResolvedValue({
            id: 'acc-1',
            type: 'INVESTMENT',
            currency: 'DOP',
          })
        : jest.fn().mockResolvedValue(
            overrides.account ?? {
              id: 'acc-1',
              type: 'INVESTMENT',
              currency: 'DOP',
            },
          ),
  };
  const service = new PlanningSavingsGoals(
    repo as unknown as PlanningSavingsGoalRepository,
    ownership as unknown as FinanceOwnershipService,
  );
  return { repo, ownership, service };
}

const now = new Date('2026-12-28T12:00:00.000Z');

describe('PlanningSavingsGoals dedicated mode', () => {
  it.each(['INVESTMENT', 'SAVINGS'])(
    'creates a dedicated goal on a %s account without opening contributions',
    async (type) => {
      const { repo, service } = setupDedicated({
        account: { id: 'acc-1', type, currency: 'DOP' },
      });

      const created = await service.createSavingsGoal(
        'user-1',
        {
          name: ' Alcanza ',
          targetAmount: 1000,
          accountId: 'acc-1',
          mode: 'DEDICATED',
          currency: 'DOP',
        },
        now,
      );

      expect(repo.createSavingsGoal).toHaveBeenCalledWith('user-1', {
        data: {
          name: 'Alcanza',
          description: undefined,
          targetAmount: 1000,
          currency: 'DOP',
          targetDate: null,
          accountId: 'acc-1',
          mode: 'DEDICATED',
          spendReducesProgress: true,
        },
        openingAmount: 0,
        now,
      });
      expect(created.currentAmount).toBe('500.00');
    },
  );

  it('rejects a dedicated goal on a CHECKING account', async () => {
    const { repo, service } = setupDedicated({
      account: { id: 'acc-1', type: 'CHECKING', currency: 'DOP' },
    });

    await expect(
      service.createSavingsGoal(
        'user-1',
        {
          name: 'Alcanza',
          targetAmount: 1000,
          accountId: 'acc-1',
          mode: 'DEDICATED',
        },
        now,
      ),
    ).rejects.toMatchObject({
      response: { code: 'DEDICATED_ACCOUNT_TYPE_NOT_ALLOWED' },
    });
    expect(repo.createSavingsGoal).not.toHaveBeenCalled();
  });

  it('rejects a dedicated goal on a CASH account', async () => {
    const { service } = setupDedicated({
      account: { id: 'acc-1', type: 'CASH', currency: 'DOP' },
    });

    await expect(
      service.createSavingsGoal(
        'user-1',
        {
          name: 'Alcanza',
          targetAmount: 1000,
          accountId: 'acc-1',
          mode: 'DEDICATED',
        },
        now,
      ),
    ).rejects.toMatchObject({
      response: { code: 'DEDICATED_ACCOUNT_TYPE_NOT_ALLOWED' },
    });
  });

  it('rejects a dedicated goal on an account with EARMARK goals', async () => {
    const { repo, service } = setupDedicated({
      goals: [{ id: 'goal-earmark', mode: 'EARMARK' }],
    });

    await expect(
      service.createSavingsGoal(
        'user-1',
        {
          name: 'Alcanza',
          targetAmount: 1000,
          accountId: 'acc-1',
          mode: 'DEDICATED',
        },
        now,
      ),
    ).rejects.toMatchObject({
      response: { code: 'ACCOUNT_HAS_EARMARK_GOALS' },
    });
    expect(repo.createSavingsGoal).not.toHaveBeenCalled();
  });

  it('rejects an EARMARK goal on an account that already has a dedicated goal', async () => {
    const { repo, service } = setupDedicated({
      goals: [{ id: 'goal-dedicated', mode: 'DEDICATED' }],
    });

    await expect(
      service.createSavingsGoal(
        'user-1',
        {
          name: 'Viaje',
          targetAmount: 1000,
          accountId: 'acc-1',
        },
        now,
      ),
    ).rejects.toMatchObject({
      response: { code: 'ACCOUNT_HAS_DEDICATED_GOAL' },
    });
    expect(repo.createSavingsGoal).not.toHaveBeenCalled();
  });

  it('rejects a second dedicated goal on the same account', async () => {
    const { service } = setupDedicated({
      goals: [{ id: 'goal-dedicated', mode: 'DEDICATED' }],
    });

    await expect(
      service.createSavingsGoal(
        'user-1',
        {
          name: 'Otra',
          targetAmount: 1000,
          accountId: 'acc-1',
          mode: 'DEDICATED',
        },
        now,
      ),
    ).rejects.toMatchObject({
      response: { code: 'ACCOUNT_HAS_DEDICATED_GOAL' },
    });
  });

  it('rejects changing the mode of an existing goal', async () => {
    const { repo, service } = setupDedicated({
      existing: { id: 'goal-1', mode: 'EARMARK' },
    });

    await expect(
      service.updateSavingsGoal('user-1', 'goal-1', { mode: 'DEDICATED' }, now),
    ).rejects.toMatchObject({
      response: { code: 'GOAL_MODE_NOT_CHANGEABLE' },
    });
    expect(repo.updateSavingsGoal).not.toHaveBeenCalled();
  });

  it('rejects moving a dedicated goal to an account with EARMARK goals', async () => {
    const { repo, service } = setupDedicated({
      account: { id: 'acc-2', type: 'SAVINGS', currency: 'DOP' },
      goals: [{ id: 'goal-earmark', mode: 'EARMARK' }],
      existing: { id: 'goal-1', mode: 'DEDICATED', accountId: 'acc-1' },
    });

    await expect(
      service.updateSavingsGoal(
        'user-1',
        'goal-1',
        { accountId: 'acc-2' },
        now,
      ),
    ).rejects.toMatchObject({
      response: { code: 'ACCOUNT_HAS_EARMARK_GOALS' },
    });
    expect(repo.updateSavingsGoal).not.toHaveBeenCalled();
  });

  it('rejects moving a dedicated goal to a CHECKING account', async () => {
    const { repo, service } = setupDedicated({
      account: { id: 'acc-2', type: 'CHECKING', currency: 'DOP' },
      existing: { id: 'goal-1', mode: 'DEDICATED', accountId: 'acc-1' },
    });

    await expect(
      service.updateSavingsGoal(
        'user-1',
        'goal-1',
        { accountId: 'acc-2' },
        now,
      ),
    ).rejects.toMatchObject({
      response: { code: 'DEDICATED_ACCOUNT_TYPE_NOT_ALLOWED' },
    });
    expect(repo.updateSavingsGoal).not.toHaveBeenCalled();
  });

  it('updates a dedicated goal without touching its account link', async () => {
    const { repo, service } = setupDedicated({
      existing: { id: 'goal-1', mode: 'DEDICATED', accountId: 'acc-1' },
    });

    await service.updateSavingsGoal(
      'user-1',
      'goal-1',
      { name: 'Fondo nuevo' },
      now,
    );

    expect(repo.updateSavingsGoal).toHaveBeenCalledWith('user-1', 'goal-1', {
      data: { name: 'Fondo nuevo' },
      now,
    });
  });

  it('deletes a dedicated goal without touching the account', async () => {
    const { repo, service } = setupDedicated();

    await expect(
      service.deleteSavingsGoal('user-1', 'goal-1'),
    ).resolves.toEqual({ success: true });
    expect(repo.deleteSavingsGoal).toHaveBeenCalledWith('user-1', 'goal-1');
  });
});

describe('PlanningSavingsGoals dedicated history', () => {
  it('lists rendimiento and pérdida adjustments from the linked account', async () => {
    const { repo, service } = setupDedicated({
      existing: { mode: 'DEDICATED', accountId: 'acc-1' },
    });
    const returnAt = new Date('2026-12-28T14:00:00.000Z');
    const lossAt = new Date('2026-12-28T15:00:00.000Z');
    repo.listDedicatedGoalAdjustments.mockResolvedValue([
      {
        id: 'tx-loss',
        accountId: 'acc-1',
        amount: '100',
        adjustmentKind: 'LOSS',
        transactionDate: lossAt,
        createdAt: lossAt,
      },
      {
        id: 'tx-return',
        accountId: 'acc-1',
        amount: '200',
        adjustmentKind: 'RETURN',
        transactionDate: returnAt,
        createdAt: returnAt,
      },
    ]);

    const page = await service.listSavingsGoalContributions(
      'user-1',
      'goal-1',
      { limit: 10 },
    );

    expect(repo.listDedicatedGoalAdjustments).toHaveBeenCalledWith(
      'user-1',
      'acc-1',
      { limit: 10 },
    );
    expect(repo.listSavingsGoalContributions).not.toHaveBeenCalled();
    expect(page.hasMore).toBe(false);
    expect(page.items).toEqual([
      expect.objectContaining({
        id: 'tx-loss',
        goalId: 'goal-1',
        amount: '100',
        kind: 'LOSS',
        accountId: 'acc-1',
        destinationAccountId: null,
        transactionId: 'tx-loss',
        transferGroupId: null,
        notes: null,
        contributedAt: lossAt,
        createdAt: lossAt,
      }),
      expect.objectContaining({
        id: 'tx-return',
        goalId: 'goal-1',
        amount: '200',
        kind: 'RETURN',
        transactionId: 'tx-return',
        contributedAt: returnAt,
      }),
    ]);
  });

  it('keeps contributions history for EARMARK goals', async () => {
    const { repo, service } = setupDedicated({
      existing: { mode: 'EARMARK', accountId: 'acc-1' },
    });
    repo.listSavingsGoalContributions.mockResolvedValue([
      {
        id: 'con-1',
        goalId: 'goal-1',
        amount: '50',
        kind: 'CONTRIBUTION',
        contributedAt: new Date('2026-12-01T00:00:00.000Z'),
      },
    ]);

    const page = await service.listSavingsGoalContributions(
      'user-1',
      'goal-1',
      { limit: 10 },
    );

    expect(repo.listDedicatedGoalAdjustments).not.toHaveBeenCalled();
    expect(page.items[0]).toMatchObject({
      id: 'con-1',
      amount: '50',
      kind: 'CONTRIBUTION',
    });
  });

  it('returns an empty history for a dedicated goal without account', async () => {
    const { repo, service } = setupDedicated({
      existing: { mode: 'DEDICATED', accountId: null },
    });

    await expect(
      service.listSavingsGoalContributions('user-1', 'goal-1', { limit: 10 }),
    ).resolves.toEqual({ items: [], nextCursor: null, hasMore: false });
    expect(repo.listDedicatedGoalAdjustments).not.toHaveBeenCalled();
  });

  it('paginates dedicated history with a cursor keyed by transaction date', async () => {
    const { repo, service } = setupDedicated({
      existing: { mode: 'DEDICATED', accountId: 'acc-1' },
    });
    const firstAt = new Date('2026-12-28T15:00:00.000Z');
    repo.listDedicatedGoalAdjustments.mockResolvedValue([
      {
        id: 'tx-2',
        accountId: 'acc-1',
        amount: '10',
        adjustmentKind: 'RETURN',
        transactionDate: firstAt,
        createdAt: firstAt,
      },
      {
        id: 'tx-1',
        accountId: 'acc-1',
        amount: '5',
        adjustmentKind: 'RETURN',
        transactionDate: new Date('2026-12-27T15:00:00.000Z'),
        createdAt: new Date('2026-12-27T15:00:00.000Z'),
      },
    ]);

    const page = await service.listSavingsGoalContributions(
      'user-1',
      'goal-1',
      { limit: 1 },
    );

    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.id).toBe('tx-2');
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).toEqual(expect.any(String));
  });
});
