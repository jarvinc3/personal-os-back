import type { StoredMovement } from '../../shared/domain/deletion-snapshot';
import { restoreLedgerRows } from './restore-ledger-rows';

type CardRow = {
  id: string;
  type: 'CREDIT' | 'DEBIT';
  accountId: string | null;
};

type BudgetRow = {
  id: string;
  categoryId: string | null;
  includeChildren: boolean;
  periodStart: Date;
  periodEnd: Date;
  categories: Array<{
    categoryId: string;
    category: { parentId: string | null };
  }>;
};

const ACCOUNT = 'account-1';
const DAY = new Date('2026-10-15T15:30:00.000Z');

function movement(overrides: Partial<StoredMovement> = {}): StoredMovement {
  return {
    id: 'tx-1',
    accountId: ACCOUNT,
    cardId: null,
    type: 'DEBIT',
    status: 'CONFIRMED',
    amount: '10.00',
    amountBaseCurrency: '10.00',
    currency: 'DOP',
    categoryId: null,
    transactionDate: DAY.toISOString(),
    ...overrides,
  };
}

function setup(cards: CardRow[] = [], budgets: BudgetRow[] = []) {
  const tx = {
    finCard: { findMany: jest.fn(() => Promise.resolve(cards)) },
    finAccount: { update: jest.fn(() => Promise.resolve({})) },
    finSavingsGoal: { findMany: jest.fn(() => Promise.resolve([])) },
    finCardBalance: { upsert: jest.fn(() => Promise.resolve({})) },
    finBudget: {
      findMany: jest.fn(() => Promise.resolve(budgets)),
      update: jest.fn(() => Promise.resolve({})),
    },
  };
  return tx;
}

type Tx = ReturnType<typeof setup>;

function increments(tx: Tx): string[] {
  return [
    ...tx.finAccount.update.mock.calls.map((call) =>
      String(
        (call as [{ data: { balance: { increment: unknown } } }])[0].data
          .balance.increment,
      ),
    ),
    ...tx.finCardBalance.upsert.mock.calls.map((call) =>
      String(
        (call as [{ update: { balance: { increment: unknown } } }])[0].update
          .balance.increment,
      ),
    ),
  ];
}

describe('restoreLedgerRows', () => {
  it('escribe una vez por cuenta aunque reponga quinientos movimientos', async () => {
    const tx = setup();
    const movements = Array.from({ length: 500 }, (_, index) =>
      movement({
        id: `tx-${index}`,
        amount: '10.00',
        amountBaseCurrency: '10.00',
      }),
    );

    await restoreLedgerRows(tx as never, 'user-1', movements);

    expect(tx.finAccount.update).toHaveBeenCalledTimes(1);
    expect(increments(tx)).toEqual(['-5000']);
  });

  it('lee las tarjetas una vez y suma por tarjeta y moneda', async () => {
    const tx = setup([{ id: 'card-1', type: 'CREDIT', accountId: null }]);
    const movements = [
      movement({
        id: 'tx-1',
        accountId: null,
        cardId: 'card-1',
        currency: 'USD',
      }),
      movement({
        id: 'tx-2',
        accountId: null,
        cardId: 'card-1',
        currency: 'USD',
      }),
    ];

    await restoreLedgerRows(tx as never, 'user-1', movements);

    expect(tx.finCard.findMany).toHaveBeenCalledTimes(1);
    expect(tx.finCardBalance.upsert).toHaveBeenCalledTimes(1);
    expect(tx.finAccount.update).not.toHaveBeenCalled();
    expect(increments(tx)).toEqual(['-20']);
  });

  it('lleva el movimiento de una tarjeta de débito a su cuenta', async () => {
    const tx = setup([{ id: 'card-2', type: 'DEBIT', accountId: 'account-2' }]);
    const movements = [
      movement({ id: 'tx-1', accountId: null, cardId: 'card-2' }),
    ];

    await restoreLedgerRows(tx as never, 'user-1', movements);

    expect(tx.finAccount.update).toHaveBeenCalledWith({
      where: { id: 'account-2' },
      data: { balance: { increment: expect.anything() } },
    });
  });

  it('ignora los movimientos que no afectan el ledger', async () => {
    const tx = setup();

    await restoreLedgerRows(tx as never, 'user-1', [
      movement({ status: 'PENDING' }),
      movement({ status: 'REVERSED' }),
    ]);

    expect(tx.finCard.findMany).not.toHaveBeenCalled();
    expect(tx.finBudget.findMany).not.toHaveBeenCalled();
    expect(tx.finAccount.update).not.toHaveBeenCalled();
  });

  it('suma el gasto de cada presupuesto una sola vez', async () => {
    const tx = setup(
      [],
      [
        {
          id: 'budget-1',
          categoryId: 'cat-1',
          includeChildren: true,
          periodStart: new Date('2026-10-01T00:00:00.000Z'),
          periodEnd: new Date('2026-10-31T00:00:00.000Z'),
          categories: [],
        },
      ],
    );
    const movements = Array.from({ length: 100 }, (_, index) =>
      movement({
        id: `tx-${index}`,
        categoryId: 'cat-1',
        amount: '2.50',
        amountBaseCurrency: '2.50',
      }),
    );

    await restoreLedgerRows(tx as never, 'user-1', movements);

    expect(tx.finBudget.findMany).toHaveBeenCalledTimes(1);
    expect(tx.finBudget.update).toHaveBeenCalledTimes(1);
    expect(tx.finBudget.update).toHaveBeenCalledWith({
      where: { id: 'budget-1' },
      data: { amountSpent: { increment: expect.anything() } },
    });
    const [call] = tx.finBudget.update.mock.calls[0] as [
      { data: { amountSpent: { increment: unknown } } },
    ];
    expect(String(call.data.amountSpent.increment)).toBe('250');
  });

  it('empareja el presupuesto por categoría hija y respeta includeChildren', async () => {
    const tx = setup(
      [],
      [
        {
          id: 'budget-child',
          categoryId: null,
          includeChildren: true,
          periodStart: new Date('2026-10-01T00:00:00.000Z'),
          periodEnd: new Date('2026-10-31T00:00:00.000Z'),
          categories: [
            { categoryId: 'cat-child', category: { parentId: 'cat-1' } },
          ],
        },
        {
          id: 'budget-without-children',
          categoryId: null,
          includeChildren: false,
          periodStart: new Date('2026-10-01T00:00:00.000Z'),
          periodEnd: new Date('2026-10-31T00:00:00.000Z'),
          categories: [
            { categoryId: 'cat-child', category: { parentId: 'cat-1' } },
          ],
        },
      ],
    );

    await restoreLedgerRows(tx as never, 'user-1', [
      movement({ categoryId: 'cat-1' }),
    ]);

    expect(tx.finBudget.update).toHaveBeenCalledTimes(1);
    expect(tx.finBudget.update).toHaveBeenCalledWith({
      where: { id: 'budget-child' },
      data: { amountSpent: { increment: expect.anything() } },
    });
  });

  it('no consulta presupuestos cuando ningún movimiento tiene categoría', async () => {
    const tx = setup();

    await restoreLedgerRows(tx as never, 'user-1', [movement(), movement()]);

    expect(tx.finBudget.findMany).not.toHaveBeenCalled();
    expect(tx.finBudget.update).not.toHaveBeenCalled();
  });

  it('deja fuera del presupuesto el movimiento de un día sin período', async () => {
    const tx = setup(
      [],
      [
        {
          id: 'budget-1',
          categoryId: 'cat-1',
          includeChildren: true,
          periodStart: new Date('2026-09-01T00:00:00.000Z'),
          periodEnd: new Date('2026-09-30T00:00:00.000Z'),
          categories: [],
        },
      ],
    );

    await restoreLedgerRows(tx as never, 'user-1', [
      movement({ categoryId: 'cat-1' }),
    ]);

    expect(tx.finBudget.update).not.toHaveBeenCalled();
  });
});
