import { DELETION_MODEL } from '../../shared/domain/deletion-snapshot';
import { CatalogAccountRepository } from './catalog-account.repository';

function setup() {
  const tx = {
    finAccount: {
      findFirst: jest.fn().mockResolvedValue({ id: 'acc-1', userId: 'user-1' }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    finCard: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finLoan: { findMany: jest.fn().mockResolvedValue([]) },
    finReceivablePayment: { findMany: jest.fn().mockResolvedValue([]) },
    finSavingsGoalContribution: { findMany: jest.fn().mockResolvedValue([]) },
    finSavingsGoal: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const prisma = {
    $transaction: jest.fn((run: (client: unknown) => Promise<unknown>) =>
      run(tx),
    ),
  };
  const journal = { record: jest.fn().mockResolvedValue({ id: 'entry-1' }) };
  const repo = new CatalogAccountRepository(prisma as never, journal as never);
  return { repo, journal, tx };
}

const DELETE_INPUT = { userId: 'user-1', id: 'acc-1', movements: [] };

describe('CatalogAccountRepository.hasSavingsGoalMoney', () => {
  it('solo cuenta metas con dinero apartado', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const repo = new CatalogAccountRepository(
      { finSavingsGoal: { findFirst } } as never,
      {} as never,
    );

    await expect(repo.hasSavingsGoalMoney('acc-1')).resolves.toBe(false);
    expect(findFirst).toHaveBeenCalledWith({
      where: { accountId: 'acc-1', currentAmount: { gt: 0 } },
      select: { id: true },
    });
  });
});

describe('CatalogAccountRepository.deleteAccount', () => {
  it('guarda el snapshot y borra cuando no se pide el borrado definitivo', async () => {
    const { repo, journal, tx } = setup();

    await expect(repo.deleteAccount(DELETE_INPUT)).resolves.toEqual({
      count: 1,
    });
    expect(journal.record).toHaveBeenCalledTimes(1);
    expect(tx.finAccount.deleteMany).toHaveBeenCalledWith({
      where: { id: 'acc-1', userId: 'user-1' },
    });
  });

  it('guarda las metas que apuntaban a la cuenta para volver a enlazarlas al restaurar', async () => {
    const { repo, journal, tx } = setup();
    tx.finSavingsGoal.findMany.mockResolvedValueOnce([{ id: 'goal-1' }]);

    await repo.deleteAccount(DELETE_INPUT);

    expect(journal.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        snapshot: expect.objectContaining({
          accountsCleared: expect.arrayContaining([
            {
              model: DELETION_MODEL.savingsGoal,
              rowId: 'goal-1',
              accountId: 'acc-1',
            },
          ]),
        }),
      }),
    );
  });

  it('borra sin entrada en el diario cuando se pide permanente', async () => {
    const { repo, journal, tx } = setup();

    await expect(
      repo.deleteAccount({ ...DELETE_INPUT, permanent: true }),
    ).resolves.toEqual({ count: 1 });
    expect(journal.record).not.toHaveBeenCalled();
    expect(tx.finCard.deleteMany).toHaveBeenCalledTimes(1);
    expect(tx.finAccount.deleteMany).toHaveBeenCalledTimes(1);
  });
});
