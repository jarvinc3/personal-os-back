import {
  DELETION_MODEL,
  type DeletionSnapshot,
} from '../../shared/domain/deletion-snapshot';
import { merchantDeletionSnapshot } from './merchant-deletion';

const CREATED_AT = new Date('2026-10-01T10:00:00.000Z');

function merchant() {
  return {
    id: 'merchant-1',
    userId: 'user-1',
    name: 'Supermercado Nacional',
    normalizedKey: 'SUPERMERCADO NACIONAL',
    categoryId: null,
    categorySource: null,
    domain: null,
    logoPath: null,
    customLogoPath: null,
    logoUrl: null,
    createdAt: CREATED_AT,
    aliases: [
      {
        id: 'alias-1',
        merchantId: 'merchant-1',
        userId: 'user-1',
        alias: 'Nacional',
        normalizedKey: 'NACIONAL',
        createdAt: CREATED_AT,
      },
    ],
  };
}

function dismissal() {
  return {
    id: 'dismissal-1',
    userId: 'user-1',
    merchantId: 'merchant-1',
    otherMerchantId: 'merchant-2',
    createdAt: CREATED_AT,
  };
}

function rowsOf(snapshot: DeletionSnapshot, model: string) {
  return snapshot.rows.filter((row) => row.model === model);
}

describe('merchantDeletionSnapshot', () => {
  it('guarda el comercio, sus alias y sus pares descartados', () => {
    const snapshot = merchantDeletionSnapshot({
      merchant: merchant(),
      dismissals: [dismissal()],
      linkedMovementIds: [],
      linkedRecurringPatternIds: [],
    });

    expect(
      rowsOf(snapshot, DELETION_MODEL.merchant).map((row) => row.values),
    ).toEqual([
      {
        id: 'merchant-1',
        userId: 'user-1',
        name: 'Supermercado Nacional',
        normalizedKey: 'SUPERMERCADO NACIONAL',
        categoryId: null,
        categorySource: null,
        domain: null,
        logoPath: null,
        customLogoPath: null,
        logoUrl: null,
        createdAt: CREATED_AT.toISOString(),
      },
    ]);
    expect(
      rowsOf(snapshot, DELETION_MODEL.merchantAlias).map((row) => row.values),
    ).toEqual([
      {
        id: 'alias-1',
        merchantId: 'merchant-1',
        userId: 'user-1',
        alias: 'Nacional',
        normalizedKey: 'NACIONAL',
        createdAt: CREATED_AT.toISOString(),
      },
    ]);
    expect(
      rowsOf(snapshot, DELETION_MODEL.merchantDuplicateDismissal).map(
        (row) => row.values.id,
      ),
    ).toEqual(['dismissal-1']);
  });

  it('guarda los movimientos y los recurrentes vinculados para volver a enlazarlos', () => {
    const snapshot = merchantDeletionSnapshot({
      merchant: merchant(),
      dismissals: [],
      linkedMovementIds: ['tx-1', 'tx-2'],
      linkedRecurringPatternIds: ['pattern-1'],
    });

    expect(snapshot.merchantsCleared).toEqual([
      {
        model: DELETION_MODEL.transaction,
        rowId: 'tx-1',
        merchantId: 'merchant-1',
      },
      {
        model: DELETION_MODEL.transaction,
        rowId: 'tx-2',
        merchantId: 'merchant-1',
      },
      {
        model: DELETION_MODEL.recurringPattern,
        rowId: 'pattern-1',
        merchantId: 'merchant-1',
      },
    ]);
  });

  it('un comercio sin alias, movimientos ni recurrentes deja solo su fila', () => {
    const snapshot = merchantDeletionSnapshot({
      merchant: { ...merchant(), aliases: [] },
      dismissals: [],
      linkedMovementIds: [],
      linkedRecurringPatternIds: [],
    });

    expect(snapshot.rows).toHaveLength(1);
    expect(snapshot.merchantsCleared).toEqual([]);
  });
});
