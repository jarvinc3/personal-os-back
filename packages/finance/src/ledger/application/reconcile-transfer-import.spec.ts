import {
  reconcileTransferImport,
  type ImportedTransferOperation,
} from './reconcile-transfer-import';

const incoming = {
  fromAccountId: 'bank-1',
  toAccountId: 'investment-1',
  amount: 500,
  currency: 'DOP',
  transactionDate: new Date('2026-12-11T12:00:00.000Z'),
  bankReference: null,
};

function operation(
  overrides: Partial<ImportedTransferOperation> = {},
): ImportedTransferOperation {
  return {
    transferGroupId: 'group-1',
    sourceTransactionId: 'source-1',
    fromAccountId: 'bank-1',
    toAccountId: 'investment-1',
    externalReference: null,
    amount: 500,
    currency: 'DOP',
    transactionDate: new Date('2026-12-11T11:54:00.000Z'),
    ...overrides,
  };
}

describe('reconcileTransferImport', () => {
  it('deduplicates a second notice with the same amount, date and accounts', () => {
    expect(
      reconcileTransferImport({ incoming, existing: [operation()] }),
    ).toEqual({
      kind: 'duplicate',
      transactionId: 'source-1',
      transferGroupId: 'group-1',
      matchedBy: 'SIMILAR',
    });
  });

  it('deduplicates by shared reference within seven days', () => {
    expect(
      reconcileTransferImport({
        incoming: { ...incoming, bankReference: 'REF-1' },
        existing: [
          operation({
            externalReference: 'REF-1',
            transactionDate: new Date('2026-12-05T12:00:00.000Z'),
          }),
        ],
      }),
    ).toMatchObject({ kind: 'duplicate', matchedBy: 'REFERENCE' });
  });

  it('reviews a shared reference with another operation', () => {
    expect(
      reconcileTransferImport({
        incoming: { ...incoming, bankReference: 'REF-1' },
        existing: [
          operation({
            externalReference: 'REF-1',
            toAccountId: 'investment-other',
          }),
        ],
      }),
    ).toEqual({
      kind: 'review',
      reason: 'TRANSFER_REFERENCE_CONFLICT',
      candidateTransactionIds: ['source-1'],
    });
  });

  it('reviews ambiguous candidates instead of importing a duplicate', () => {
    expect(
      reconcileTransferImport({
        incoming,
        existing: [
          operation(),
          operation({
            transferGroupId: 'group-2',
            sourceTransactionId: 'source-2',
          }),
        ],
      }),
    ).toEqual({
      kind: 'review',
      reason: 'TRANSFER_FUND_DUPLICATE_AMBIGUOUS',
      candidateTransactionIds: ['source-1', 'source-2'],
    });
  });

  it('imports when no operation matches', () => {
    expect(
      reconcileTransferImport({
        incoming,
        existing: [operation({ amount: 501 })],
      }),
    ).toEqual({ kind: 'new' });
  });
});
