import type { RoutedSignal } from '@personal-os/contracts';
import { createFinanceSignalConsumer } from './signal-consumer.test-setup';

class PrototypeImportTransaction {
  calls: string[] = [];

  execute(): Promise<{ id: string }> {
    this.calls.push('execute');
    return Promise.resolve({ id: 'transaction-1' });
  }

  executeUnpairedTransfer(): Promise<{ id: string }> {
    this.calls.push('executeUnpairedTransfer');
    return Promise.resolve({ id: 'transfer-leg-1' });
  }

  previewImportedTransfer(): Promise<{ kind: 'new' }> {
    return Promise.resolve({ kind: 'new' });
  }

  executeImportedTransfer(): Promise<{
    kind: 'created';
    transferGroupId: string;
    sourceTransactionId: string;
    destinationTransactionId: string;
  }> {
    this.calls.push('executeImportedTransfer');
    return Promise.resolve({
      kind: 'created',
      transferGroupId: 'transfer-group-1',
      sourceTransactionId: 'transfer-debit-1',
      destinationTransactionId: 'transfer-credit-1',
    });
  }
}

const signal: RoutedSignal = {
  signalId: 'email-message-1',
  userId: 'user-1',
  signalType: 'FINANCE.TRANSACTION_DETECTED',
  schemaVersion: 1,
  occurredAt: '2026-11-02T10:00:00.000Z',
  sourceType: 'EMAIL_MESSAGE',
  sourceId: 'message-1',
  payload: {
    relevance: true,
    semanticType: 'FIN_TRANSACTION',
    routes: ['FINANCE'],
    confidence: 0.95,
    transaction: {
      kind: 'TRANSACTION',
      amount: 42.5,
      currency: 'DOP',
      transactionDate: '2026-11-01T00:00:00.000Z',
      direction: 'DEBIT',
      merchant: 'Market',
      bankStatusNormalized: 'COMPLETED',
    },
  },
};

describe('createFinanceSignalConsumer', () => {
  it('keeps the prototype methods of a real ImportFinancialTransactionUseCase', async () => {
    const importTransaction = new PrototypeImportTransaction();
    const prisma = {
      finSignalImport: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest.fn(),
      },
      finAccount: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'account-1',
            accountNumberLast4: null,
            type: 'CHECKING',
            currency: 'DOP',
            isDefaultForInstitution: true,
          },
        ]),
      },
      finCard: { findMany: jest.fn().mockResolvedValue([]) },
      finCategory: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const ledger = {
      findTransactionByImportReference: jest.fn().mockResolvedValue(null),
      findTransactionByExternalReference: jest.fn().mockResolvedValue(null),
      findTransactionsByExternalReference: jest.fn().mockResolvedValue([]),
      findImportedTransactionByEmailMessageId: jest
        .fn()
        .mockResolvedValue(null),
      findReverseCandidates: jest.fn().mockResolvedValue([]),
      findReverseCandidatesByCard: jest.fn().mockResolvedValue([]),
      findLinkedRefundTotal: jest.fn().mockResolvedValue(0),
      findDedupeCandidate: jest.fn().mockResolvedValue(null),
      findLatestCategoryIdByMerchant: jest.fn().mockResolvedValue(null),
    };
    const consumer = createFinanceSignalConsumer({
      prisma,
      importTransaction,
      ledger,
      reverseTransaction: { execute: jest.fn() },
      cardPaymentImport: {
        preview: jest.fn(),
        execute: jest.fn(),
      },
      merchants: { suggest: jest.fn(), resolve: jest.fn() },
      baseCurrency: { execute: jest.fn().mockResolvedValue('DOP') },
    });

    await expect(consumer.consume(signal)).resolves.toMatchObject({
      outcome: 'APPLIED',
      domainReferences: [{ type: 'FinTransaction', id: 'transaction-1' }],
    });
    expect(importTransaction.calls).toContain('execute');
  });
});
