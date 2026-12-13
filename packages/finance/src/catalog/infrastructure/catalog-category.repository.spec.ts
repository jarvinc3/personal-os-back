import { CatalogCategoryRepository } from './catalog-category.repository';

function setup() {
  const tx = {
    finCategory: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'cat-1',
        userId: 'user-1',
        name: 'Comida',
        isSystem: false,
      }),
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    finBudget: { findMany: jest.fn().mockResolvedValue([]) },
    finTransaction: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };
  const prisma = {
    $transaction: jest.fn((run: (client: unknown) => Promise<unknown>) =>
      run(tx),
    ),
  };
  const journal = { record: jest.fn().mockResolvedValue({ id: 'entry-1' }) };
  const repo = new CatalogCategoryRepository(prisma as never, journal as never);
  return { repo, journal, tx };
}

describe('CatalogCategoryRepository.deleteCategory', () => {
  it('guarda el snapshot y borra cuando no se pide el borrado definitivo', async () => {
    const { repo, journal, tx } = setup();

    await expect(repo.deleteCategory('user-1', 'cat-1')).resolves.toEqual({
      count: 1,
    });
    expect(journal.record).toHaveBeenCalledTimes(1);
    expect(tx.finCategory.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['cat-1'] }, userId: 'user-1', isSystem: false },
    });
  });

  it('borra sin entrada en el diario cuando se pide permanente', async () => {
    const { repo, journal, tx } = setup();

    await expect(
      repo.deleteCategory('user-1', 'cat-1', { permanent: true }),
    ).resolves.toEqual({ count: 1 });
    expect(journal.record).not.toHaveBeenCalled();
    expect(tx.finCategory.deleteMany).toHaveBeenCalledTimes(1);
  });
});
