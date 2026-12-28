import { DELETION_MODEL } from '../../shared/domain/deletion-snapshot';
import { CatalogInstitutionRepository } from './catalog-institution.repository';

function setup() {
  const tx = {
    finInstitution: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ id: 'inst-1', userId: 'user-1' }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    finAccount: { findMany: jest.fn().mockResolvedValue([]) },
    finCard: { findMany: jest.fn().mockResolvedValue([]) },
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
  const repo = new CatalogInstitutionRepository(
    prisma as never,
    journal as never,
  );
  return { repo, journal, tx };
}

const DELETE_INPUT = { userId: 'user-1', id: 'inst-1', movements: [] };

describe('CatalogInstitutionRepository.hasSavingsGoalMoneyInInstitution', () => {
  it('busca metas con dinero en cuentas de la institución del usuario', async () => {
    const findFirst = jest.fn().mockResolvedValue({ id: 'goal-1' });
    const repo = new CatalogInstitutionRepository(
      { finSavingsGoal: { findFirst } } as never,
      {} as never,
    );

    await expect(
      repo.hasSavingsGoalMoneyInInstitution('user-1', 'inst-1'),
    ).resolves.toBe(true);
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        currentAmount: { gt: 0 },
        account: { institutionId: 'inst-1' },
      },
      select: { id: true },
    });
  });
});

describe('CatalogInstitutionRepository.deleteInstitution', () => {
  it('guarda el snapshot y borra cuando no se pide el borrado definitivo', async () => {
    const { repo, journal, tx } = setup();

    await expect(repo.deleteInstitution(DELETE_INPUT)).resolves.toEqual({
      count: 1,
    });
    expect(journal.record).toHaveBeenCalledTimes(1);
    expect(tx.finInstitution.deleteMany).toHaveBeenCalledWith({
      where: { id: 'inst-1', userId: 'user-1' },
    });
  });

  it('guarda las metas de sus cuentas para volver a enlazarlas al restaurar', async () => {
    const { repo, journal, tx } = setup();
    tx.finAccount.findMany.mockResolvedValueOnce([{ id: 'acc-1' }]);
    tx.finSavingsGoal.findMany.mockResolvedValueOnce([{ id: 'goal-1' }]);

    await repo.deleteInstitution(DELETE_INPUT);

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
      repo.deleteInstitution({ ...DELETE_INPUT, permanent: true }),
    ).resolves.toEqual({ count: 1 });
    expect(journal.record).not.toHaveBeenCalled();
    expect(tx.finInstitution.deleteMany).toHaveBeenCalledTimes(1);
  });
});
