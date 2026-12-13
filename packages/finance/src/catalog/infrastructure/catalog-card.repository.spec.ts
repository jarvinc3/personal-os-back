import { CatalogCardRepository } from './catalog-card.repository';

function setup() {
  const tx = {
    finCard: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'card-1',
        userId: 'user-1',
        institutionId: 'inst-1',
        accountId: null,
        name: 'Visa',
        type: 'CREDIT',
        isActive: true,
        balances: [],
        statements: [],
      }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const prisma = {
    $transaction: jest.fn((run: (client: unknown) => Promise<unknown>) =>
      run(tx),
    ),
  };
  const journal = { record: jest.fn().mockResolvedValue({ id: 'entry-1' }) };
  const repo = new CatalogCardRepository(prisma as never, journal as never);
  return { repo, journal, tx };
}

const DELETE_INPUT = { userId: 'user-1', id: 'card-1', movements: [] };

describe('CatalogCardRepository.deleteCard', () => {
  it('guarda el snapshot y borra cuando no se pide el borrado definitivo', async () => {
    const { repo, journal, tx } = setup();

    await expect(repo.deleteCard(DELETE_INPUT)).resolves.toEqual({ count: 1 });
    expect(journal.record).toHaveBeenCalledTimes(1);
    expect(tx.finCard.deleteMany).toHaveBeenCalledWith({
      where: { id: 'card-1', userId: 'user-1' },
    });
  });

  it('borra sin entrada en el diario cuando se pide permanente', async () => {
    const { repo, journal, tx } = setup();

    await expect(
      repo.deleteCard({ ...DELETE_INPUT, permanent: true }),
    ).resolves.toEqual({ count: 1 });
    expect(journal.record).not.toHaveBeenCalled();
    expect(tx.finCard.deleteMany).toHaveBeenCalledWith({
      where: { id: 'card-1', userId: 'user-1' },
    });
  });
});
