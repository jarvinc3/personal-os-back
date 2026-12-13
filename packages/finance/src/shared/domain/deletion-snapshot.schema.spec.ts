import { parseDeletionSnapshot } from './deletion-snapshot.schema';
import { DELETION_MODEL } from './deletion-snapshot';

function storedSnapshot() {
  return {
    rows: [
      {
        model: DELETION_MODEL.institution,
        values: { id: 'institution-1', name: 'Banco' },
      },
      {
        model: DELETION_MODEL.transaction,
        values: { id: 'tx-1', accountId: 'account-1', amount: '10.00' },
      },
    ],
    updates: [
      {
        model: DELETION_MODEL.loan,
        id: 'loan-1',
        values: { id: 'loan-1', balance: '500.00' },
      },
    ],
    ledgerReversed: ['tx-1'],
    categoriesCleared: [{ transactionId: 'tx-1', categoryId: 'cat-1' }],
    accountsCleared: [
      { model: DELETION_MODEL.transaction, rowId: 'tx-1', accountId: 'a-1' },
    ],
    merchantsCleared: [
      {
        model: DELETION_MODEL.recurringPattern,
        rowId: 'pattern-1',
        merchantId: 'merchant-1',
      },
    ],
  };
}

describe('parseDeletionSnapshot', () => {
  it('acepta el snapshot completo que escribe el diario', () => {
    const parsed = parseDeletionSnapshot(storedSnapshot());

    expect(parsed.ok).toBe(true);
  });

  it('rechaza un modelo que no está en la lista cerrada', () => {
    const stored = storedSnapshot();
    stored.rows[0] = { model: 'FinRemoved' as never, values: { id: 'x' } };

    const parsed = parseDeletionSnapshot(stored);

    expect(parsed).toEqual({
      ok: false,
      fields: expect.arrayContaining(['rows.0.model']),
    });
  });

  it('rechaza la fila que perdió su id', () => {
    const stored = storedSnapshot();
    stored.rows[1] = {
      model: DELETION_MODEL.transaction,
      values: { amount: '10.00' } as never,
    };

    const parsed = parseDeletionSnapshot(stored);

    expect(parsed.ok).toBe(false);
  });

  it('rechaza un enlace con el nombre de campo equivocado', () => {
    const stored = storedSnapshot();
    stored.categoriesCleared = [
      { transactionId: 'tx-1', category: 'cat-1' } as never,
    ];

    const parsed = parseDeletionSnapshot(stored);

    expect(parsed).toEqual({
      ok: false,
      fields: ['categoriesCleared.0.categoryId'],
    });
  });

  it('nombra como mucho cinco campos para no llenar el error', () => {
    const stored = {
      rows: Array.from({ length: 8 }, () => ({ model: 'Nope', values: {} })),
    };

    const parsed = parseDeletionSnapshot(stored);

    expect(parsed.ok).toBe(false);
    expect(parsed.ok === false && parsed.fields).toHaveLength(5);
  });

  it('rechaza lo que no es un objeto', () => {
    expect(parseDeletionSnapshot('truncado').ok).toBe(false);
    expect(parseDeletionSnapshot(null).ok).toBe(false);
  });
});
