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
    sumEarmarkedByAccount: jest.fn().mockResolvedValue(options.earmarked ?? 0),
  };
  const ownership = {
    assertAccountOwned: jest
      .fn()
      .mockImplementation((_userId: string, accountId: string) =>
        Promise.resolve({
          id: accountId,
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
