import { MerchantsRepository } from './merchants.repository';

function setup() {
  const tx = {
    finMerchant: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'merchant-1',
        userId: 'user-1',
        name: 'Uber',
        normalizedKey: 'UBER',
        categoryId: null,
        categorySource: null,
        domain: null,
        logoPath: null,
        customLogoPath: null,
        logoUrl: null,
        createdAt: new Date('2026-10-01T00:00:00.000Z'),
        aliases: [],
      }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    finMerchantDuplicateDismissal: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    finTransaction: { findMany: jest.fn().mockResolvedValue([]) },
    finRecurringPattern: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const prisma = {
    $transaction: jest.fn((run: (client: unknown) => Promise<unknown>) =>
      run(tx),
    ),
  };
  const journal = { record: jest.fn().mockResolvedValue({ id: 'entry-1' }) };
  const repo = new MerchantsRepository(prisma as never, journal as never);
  return { repo, journal, tx };
}

const DELETE_INPUT = { userId: 'user-1', id: 'merchant-1' };

describe('MerchantsRepository.deleteMerchant', () => {
  it('guarda el snapshot y borra cuando no se pide el borrado definitivo', async () => {
    const { repo, journal, tx } = setup();

    await expect(repo.deleteMerchant(DELETE_INPUT)).resolves.toEqual({
      count: 1,
    });
    expect(journal.record).toHaveBeenCalledTimes(1);
    expect(tx.finMerchant.deleteMany).toHaveBeenCalledWith({
      where: { id: 'merchant-1', userId: 'user-1' },
    });
  });

  it('borra sin entrada en el diario cuando se pide permanente', async () => {
    const { repo, journal, tx } = setup();

    await expect(
      repo.deleteMerchant({ ...DELETE_INPUT, permanent: true }),
    ).resolves.toEqual({ count: 1 });
    expect(journal.record).not.toHaveBeenCalled();
    expect(tx.finMerchant.deleteMany).toHaveBeenCalledTimes(1);
  });
});
