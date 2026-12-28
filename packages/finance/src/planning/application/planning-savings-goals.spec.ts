import type { FinanceOwnershipService } from '../../shared/application/finance-ownership.service';
import type { PlanningSavingsGoalRepository } from '../infrastructure/planning-savings-goal.repository';
import { PlanningSavingsGoals } from './planning-savings-goals';

type GoalRow = {
  id: string;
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

function setup(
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
    createSavingsGoal: jest.fn().mockResolvedValue(goalRow()),
    findSavingsGoal: jest.fn().mockResolvedValue(goalRow(overrides.existing)),
    updateSavingsGoal: jest.fn().mockResolvedValue(undefined),
    deleteSavingsGoal: jest.fn().mockResolvedValue({ count: 1 }),
    restoreSavingsGoal: jest.fn().mockResolvedValue({ count: 1 }),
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
      const { repo, service } = setup({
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
    const { repo, service } = setup({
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
    const { service } = setup({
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
    const { repo, service } = setup({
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
    const { repo, service } = setup({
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
    const { service } = setup({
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
    const { repo, service } = setup({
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
    const { repo, service } = setup({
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
    const { repo, service } = setup({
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
    const { repo, service } = setup({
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
    const { repo, service } = setup();

    await expect(
      service.deleteSavingsGoal('user-1', 'goal-1'),
    ).resolves.toEqual({ success: true });
    expect(repo.deleteSavingsGoal).toHaveBeenCalledWith('user-1', 'goal-1');
  });
});
