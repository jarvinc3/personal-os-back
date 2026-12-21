import { logicalTransactionsWhere } from './logical-transaction-query';

describe('logicalTransactionsWhere', () => {
  it('lists standalone rows plus source legs of transfers', () => {
    const where = logicalTransactionsWhere('user-1', {});
    expect(where.userId).toBe('user-1');
    expect(where.AND).toEqual(
      expect.arrayContaining([
        {
          OR: [
            { transferGroupId: null },
            {
              transferGroupId: { not: null },
              type: { in: ['DEBIT', 'CARD_PAYMENT'] },
              OR: [{ legRole: null }, { legRole: 'SOURCE' }],
            },
          ],
        },
      ]),
    );
  });

  it('excludes adjustments by default', () => {
    const where = logicalTransactionsWhere('user-1', {});
    expect(where.AND).toEqual(
      expect.arrayContaining([{ type: { not: 'ADJUSTMENT' } }]),
    );
  });

  it('keeps adjustments when includeAdjustments is true', () => {
    const where = logicalTransactionsWhere('user-1', {
      includeAdjustments: true,
    });
    expect(where.AND).not.toEqual(
      expect.arrayContaining([{ type: { not: 'ADJUSTMENT' } }]),
    );
  });

  it('keeps the explicit ADJUSTMENT filter', () => {
    const where = logicalTransactionsWhere('user-1', { type: 'ADJUSTMENT' });
    expect(where.AND).toEqual(expect.arrayContaining([{ type: 'ADJUSTMENT' }]));
  });

  it('filters TRANSFER as source DEBIT legs of a group', () => {
    const where = logicalTransactionsWhere('user-1', { type: 'TRANSFER' });
    expect(where.AND).toEqual(
      expect.arrayContaining([
        {
          transferGroupId: { not: null },
          type: 'DEBIT',
          OR: [{ legRole: null }, { legRole: 'SOURCE' }],
        },
      ]),
    );
  });

  it('filters CARD_PAYMENT as source CARD_PAYMENT legs of a group', () => {
    const where = logicalTransactionsWhere('user-1', { type: 'CARD_PAYMENT' });
    expect(where.AND).toEqual(
      expect.arrayContaining([
        {
          transferGroupId: { not: null },
          type: 'CARD_PAYMENT',
          OR: [{ legRole: null }, { legRole: 'SOURCE' }],
        },
      ]),
    );
  });

  it('excludes transfer legs from DEBIT and CREDIT filters', () => {
    const debit = logicalTransactionsWhere('user-1', { type: 'DEBIT' });
    expect(debit.AND).toEqual(
      expect.arrayContaining([{ type: 'DEBIT', transferGroupId: null }]),
    );
    const credit = logicalTransactionsWhere('user-1', { type: 'CREDIT' });
    expect(credit.AND).toEqual(
      expect.arrayContaining([{ type: 'CREDIT', transferGroupId: null }]),
    );
  });

  it('includes transfer groups when filtering by destination account', () => {
    const where = logicalTransactionsWhere('user-1', { accountId: 'acc-to' }, [
      'grp-1',
    ]);
    expect(where.AND).toEqual(
      expect.arrayContaining([
        {
          OR: [
            { transferGroupId: null, accountId: 'acc-to' },
            {
              transferGroupId: { in: ['grp-1'] },
              type: { in: ['DEBIT', 'CARD_PAYMENT'] },
              OR: [{ legRole: null }, { legRole: 'SOURCE' }],
            },
          ],
        },
      ]),
    );
  });

  it('does not include transfer groups when filtering DEBIT by account', () => {
    const where = logicalTransactionsWhere(
      'user-1',
      { type: 'DEBIT', accountId: 'acc-1' },
      ['grp-1'],
    );
    expect(where.AND).toEqual(expect.arrayContaining([{ accountId: 'acc-1' }]));
    expect(JSON.stringify(where)).not.toContain('grp-1');
  });

  it('filters by amount minimum only', () => {
    const where = logicalTransactionsWhere('user-1', { amountMin: 10.5 });

    expect(where.AND).toEqual(
      expect.arrayContaining([{ amount: { gte: 10.5 } }]),
    );
  });

  it('filters by amount maximum only', () => {
    const where = logicalTransactionsWhere('user-1', { amountMax: 50 });

    expect(where.AND).toEqual(
      expect.arrayContaining([{ amount: { lte: 50 } }]),
    );
  });

  it('combines amount bounds with other filters', () => {
    const where = logicalTransactionsWhere('user-1', {
      amountMin: 10,
      amountMax: 50,
      type: 'CREDIT',
      categoryId: 'cat-1',
      search: 'nomina',
    });

    expect(where.AND).toEqual(
      expect.arrayContaining([
        { amount: { gte: 10, lte: 50 } },
        { categoryId: 'cat-1' },
        { type: 'CREDIT', transferGroupId: null },
      ]),
    );
  });
});
