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
