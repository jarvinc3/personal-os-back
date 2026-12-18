import { StatementImportsRepository } from './statement-imports.repository';

describe('StatementImportsRepository.findPriorStatementImports', () => {
  it('reads prior READY or APPLIED imports of the same card', async () => {
    const findMany = jest.fn().mockResolvedValue([{ parsed: {} }]);
    const repo = new StatementImportsRepository({
      finStatementImport: { findMany },
    } as never);

    await expect(
      repo.findPriorStatementImports({
        userId: 'user-1',
        importId: 'import-1',
        cardId: 'card-1',
        accountId: null,
      }),
    ).resolves.toEqual([{ parsed: {} }]);
    expect(findMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        id: { not: 'import-1' },
        status: { in: ['READY', 'APPLIED'] },
        cardId: 'card-1',
      },
      select: { parsed: true },
    });
  });

  it('filters by account and skips the query without a target', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const repo = new StatementImportsRepository({
      finStatementImport: { findMany },
    } as never);

    await repo.findPriorStatementImports({
      userId: 'user-1',
      importId: 'import-1',
      cardId: null,
      accountId: 'account-1',
    });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ accountId: 'account-1' }),
      }),
    );

    findMany.mockClear();
    await expect(
      repo.findPriorStatementImports({
        userId: 'user-1',
        importId: 'import-1',
        cardId: null,
        accountId: null,
      }),
    ).resolves.toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });
});
