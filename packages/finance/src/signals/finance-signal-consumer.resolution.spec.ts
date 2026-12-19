import type { RoutedSignal } from '@personal-os/contracts';
import { createFinanceSignalConsumer } from './signal-consumer.test-setup';

const purchaseSignal: RoutedSignal = {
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
      amount: 250.75,
      currency: 'DOP',
      transactionDate: '2026-11-01T18:30:00.000Z',
      direction: 'DEBIT',
      merchant: 'Farmacia',
      last4: '6506',
      movementClass: 'PURCHASE',
      bankStatusNormalized: 'APPROVED',
      statusConfidence: 0.95,
    },
  },
};

const suggestedDateSignal: RoutedSignal = {
  ...purchaseSignal,
  signalId: 'email-message-2',
  sourceId: 'message-2',
  payload: {
    ...purchaseSignal.payload,
    transaction: {
      ...purchaseSignal.payload.transaction,
      transactionDate: undefined,
      suggestedTransactionDate: '2026-11-01T18:30:00.000Z',
      suggestedTransactionDateSource: 'EMAIL_HEADER',
    },
  },
};

const transferSignal: RoutedSignal = {
  ...purchaseSignal,
  signalId: 'email-message-3',
  sourceId: 'message-3',
  payload: {
    ...purchaseSignal.payload,
    transaction: {
      kind: 'TRANSACTION',
      amount: 1200,
      currency: 'DOP',
      transactionDate: '2026-11-01T18:30:00.000Z',
      direction: 'TRANSFER',
      movementClass: 'TRANSFER_OUT',
      bankStatusNormalized: 'COMPLETED',
      statusConfidence: 0.95,
    },
  },
};

const reversalSignal: RoutedSignal = {
  ...purchaseSignal,
  signalId: 'email-message-4',
  sourceId: 'message-4',
  payload: {
    ...purchaseSignal.payload,
    transaction: {
      kind: 'TRANSACTION',
      amount: 250.75,
      currency: 'DOP',
      transactionDate: '2026-11-02T18:30:00.000Z',
      direction: 'CREDIT',
      merchant: 'Farmacia',
      last4: '6506',
      movementClass: 'REFUND',
      bankStatusNormalized: 'REVERSED',
      statusConfidence: 0.95,
    },
  },
};

const cardPaymentSignal: RoutedSignal = {
  ...purchaseSignal,
  signalId: 'email-message-5',
  sourceId: 'message-5',
  payload: {
    ...purchaseSignal.payload,
    transaction: {
      kind: 'TRANSACTION',
      amount: 3000,
      currency: 'DOP',
      transactionDate: '2026-11-01T18:30:00.000Z',
      direction: 'DEBIT',
      merchant: 'Pago de tarjeta',
      accountNumberLast4: '0016',
      movementClass: 'CARD_PAYMENT',
      bankStatusNormalized: 'COMPLETED',
      statusConfidence: 0.95,
    },
  },
};

const visaPremia = {
  id: 'card-visa',
  lastFour: '6506',
  type: 'CREDIT',
  balances: [{ currency: 'DOP' }],
};

const bhdAccount = {
  id: 'account-bhd',
  accountNumberLast4: '0016',
  isDefaultForInstitution: false,
  type: 'SAVINGS',
  currency: 'DOP',
};

const confirmedPurchase = {
  id: 'purchase-1',
  status: 'CONFIRMED',
  type: 'DEBIT',
  transferGroupId: null,
  amount: 250.75,
  currency: 'DOP',
  accountId: null,
  cardId: 'card-visa',
  categoryId: 'category-1',
  aiMetadata: { template: 'farmacia' },
};

function setup({
  priorStatus = 'REVIEW_REQUIRED',
  accounts = [bhdAccount],
  cards = [visaPremia],
  chosenCard = {
    id: 'card-visa',
    type: 'CREDIT',
    balances: [{ currency: 'DOP' }],
  },
  chosenOriginal = confirmedPurchase,
  pendingReversals = [],
  pendingReversalStatus = 'REVIEW_REQUIRED',
}: {
  priorStatus?: string | null;
  accounts?: Array<Record<string, unknown>>;
  cards?: Array<Record<string, unknown>>;
  chosenCard?: Record<string, unknown> | null;
  chosenOriginal?: Record<string, unknown> | null;
  pendingReversals?: Array<Record<string, unknown>>;
  pendingReversalStatus?: string;
} = {}) {
  const executeRaw = jest.fn().mockResolvedValue(undefined);
  const prisma = {
    $executeRaw: executeRaw,
    $transaction: jest.fn((handler: (tx: never) => unknown) => {
      const tx = {
        $executeRaw: executeRaw,
        finSignalImport: {
          findFirst: jest
            .fn()
            .mockResolvedValue({ status: pendingReversalStatus }),
        },
      };
      return handler(tx as never);
    }),
    finSignalImport: {
      findUnique: jest.fn().mockResolvedValue(
        priorStatus === null
          ? null
          : {
              status: priorStatus,
              reviewReason: 'TRANSACTION_DATE_SUGGESTED',
              transactionId: null,
              duplicateOfTransactionId: null,
              candidate: {},
            },
      ),
      findMany: jest.fn().mockResolvedValue(pendingReversals),
      findFirst: jest.fn().mockResolvedValue({ status: pendingReversalStatus }),
      upsert: jest.fn(),
    },
    finTransaction: {
      findFirst: jest.fn().mockResolvedValue(chosenOriginal),
      findMany: jest.fn().mockResolvedValue([]),
    },
    finAccount: { findMany: jest.fn().mockResolvedValue(accounts) },
    finCard: {
      findMany: jest.fn().mockResolvedValue(cards),
      findFirst: jest.fn().mockResolvedValue(chosenCard),
    },
    finCategory: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const importTransaction = {
    execute: jest.fn().mockResolvedValue({ id: 'transaction-1' }),
    executeUnpairedTransfer: jest
      .fn()
      .mockResolvedValue({ id: 'transaction-transfer-1' }),
    executeAtmWithdrawal: jest.fn(),
    pairTransferLegs: jest.fn().mockResolvedValue(undefined),
  };
  const ledger = {
    findTransactionByImportReference: jest.fn().mockResolvedValue(null),
    findTransactionByExternalReference: jest.fn().mockResolvedValue(null),
    findTransactionsByExternalReference: jest.fn().mockResolvedValue([]),
    findImportedTransactionByEmailMessageId: jest.fn().mockResolvedValue(null),
    findReverseCandidates: jest.fn().mockResolvedValue([]),
    findReverseCandidatesByCard: jest.fn().mockResolvedValue([]),
    findLinkedRefundTotal: jest.fn().mockResolvedValue(0),
    findDedupeCandidate: jest.fn().mockResolvedValue(null),
    findLatestCategoryIdByMerchant: jest.fn().mockResolvedValue(null),
  };
  const reverseTransaction = {
    execute: jest.fn().mockResolvedValue({}),
  };
  const cardPaymentImport = {
    preview: jest.fn().mockResolvedValue({ kind: 'new' }),
    execute: jest.fn().mockResolvedValue({
      kind: 'created',
      transferGroupId: 'group-1',
      sourceTransactionId: 'transaction-payment-1',
      cardTransactionId: 'transaction-payment-2',
    }),
  };
  const consumer = createFinanceSignalConsumer({
    prisma: prisma,
    importTransaction: importTransaction,
    ledger: ledger,
    reverseTransaction: reverseTransaction,
    cardPaymentImport: cardPaymentImport,
    merchants: { suggest: jest.fn().mockResolvedValue(null) },
    baseCurrency: { execute: jest.fn().mockResolvedValue('DOP') },
  });
  return {
    consumer,
    prisma,
    importTransaction,
    ledger,
    reverseTransaction,
    cardPaymentImport,
    executeRaw,
  };
}

describe('FinanceSignalConsumer con decisión humana', () => {
  it('importa con la fecha elegida aunque el correo solo traiga una sugerencia', async () => {
    const { consumer, importTransaction, prisma } = setup();
    const transactionDate = new Date('2026-10-30T12:00:00.000Z');

    await expect(
      consumer.consumeResolved({
        signal: suggestedDateSignal,
        override: { transactionDate },
      }),
    ).resolves.toMatchObject({ outcome: 'APPLIED' });

    expect(importTransaction.execute).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ transactionDate }),
    );
    expect(prisma.finSignalImport.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ status: 'IMPORTED' }),
      }),
    );
  });

  it('usa la cuenta elegida para un movimiento sin destino', async () => {
    const { consumer, importTransaction, prisma } = setup({
      cards: [],
    });
    const signal: RoutedSignal = {
      ...purchaseSignal,
      payload: {
        ...purchaseSignal.payload,
        transaction: {
          ...purchaseSignal.payload.transaction,
          last4: undefined,
        },
      },
    };

    await expect(
      consumer.consumeResolved({
        signal,
        override: { destination: { accountId: 'account-bhd' } },
      }),
    ).resolves.toMatchObject({ outcome: 'APPLIED' });

    expect(prisma.finCard.findMany).toHaveBeenCalled();
    expect(importTransaction.execute).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ accountId: 'account-bhd', cardId: undefined }),
    );
  });

  it('registra una transferencia contra la cuenta elegida sin inventar contraparte', async () => {
    const { consumer, importTransaction } = setup();

    await expect(
      consumer.consumeResolved({
        signal: transferSignal,
        override: { destination: { accountId: 'account-bhd' } },
      }),
    ).resolves.toMatchObject({
      outcome: 'APPLIED',
      domainReferences: [{ id: 'transaction-transfer-1' }],
    });

    expect(importTransaction.executeUnpairedTransfer).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ accountId: 'account-bhd', legRole: 'SOURCE' }),
    );
  });

  it('rechaza una tarjeta como destino de una transferencia', async () => {
    const { consumer, importTransaction } = setup();

    await expect(
      consumer.consumeResolved({
        signal: transferSignal,
        override: { destination: { cardId: 'card-visa' } },
      }),
    ).resolves.toMatchObject({
      outcome: 'REVIEW_REQUIRED',
      reason: 'TRANSFER_ACCOUNT_HINT_UNSUPPORTED',
    });
    expect(importTransaction.executeUnpairedTransfer).not.toHaveBeenCalled();
  });

  it('usa la cuenta elegida como origen de un pago de tarjeta', async () => {
    const { consumer, cardPaymentImport } = setup();
    const signal: RoutedSignal = {
      ...cardPaymentSignal,
      payload: {
        ...cardPaymentSignal.payload,
        transaction: {
          ...cardPaymentSignal.payload.transaction,
          last4: '6506',
          accountNumberLast4: undefined,
        },
      },
    };

    await expect(
      consumer.consumeResolved({
        signal,
        override: { destination: { accountId: 'account-bhd' } },
      }),
    ).resolves.toMatchObject({ outcome: 'APPLIED' });

    expect(cardPaymentImport.execute).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ sourceAccountId: 'account-bhd' }),
    );
  });

  it('rechaza dos destinos en un movimiento que solo admite uno', async () => {
    const { consumer, importTransaction } = setup();
    const signal: RoutedSignal = {
      ...purchaseSignal,
      payload: {
        ...purchaseSignal.payload,
        transaction: {
          ...purchaseSignal.payload.transaction,
          last4: undefined,
        },
      },
    };

    await expect(
      consumer.consumeResolved({
        signal,
        override: {
          destination: { accountId: 'account-bhd', cardId: 'card-visa' },
        },
      }),
    ).resolves.toMatchObject({
      outcome: 'REVIEW_REQUIRED',
      reason: 'AMBIGUOUS_LEDGER_TARGET',
    });
    expect(importTransaction.execute).not.toHaveBeenCalled();
  });

  it('confirma un pago de tarjeta sin estado y lo importa como CONFIRMED', async () => {
    const { consumer, cardPaymentImport, prisma } = setup();
    const unconfirmed: RoutedSignal = {
      ...cardPaymentSignal,
      payload: {
        ...cardPaymentSignal.payload,
        transaction: {
          ...cardPaymentSignal.payload.transaction,
          last4: '6506',
          bankStatusNormalized: undefined,
          statusConfidence: undefined,
        },
      },
    };

    await expect(
      consumer.consumeResolved({
        signal: unconfirmed,
        override: { confirmedByUser: true },
      }),
    ).resolves.toMatchObject({ outcome: 'APPLIED' });

    expect(cardPaymentImport.execute).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ status: 'CONFIRMED' }),
    );
    expect(prisma.finSignalImport.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ status: 'IMPORTED' }),
      }),
    );
  });

  it('confirma un pago de tarjeta con la tarjeta y la cuenta elegidas', async () => {
    const { consumer, cardPaymentImport, prisma } = setup();
    const unconfirmed: RoutedSignal = {
      ...cardPaymentSignal,
      payload: {
        ...cardPaymentSignal.payload,
        transaction: {
          ...cardPaymentSignal.payload.transaction,
          last4: '6506',
          bankStatusNormalized: undefined,
        },
      },
    };

    await expect(
      consumer.consumeResolved({
        signal: unconfirmed,
        override: {
          confirmedByUser: true,
          destination: {
            cardId: 'card-visa',
            accountId: 'account-bhd',
          },
        },
      }),
    ).resolves.toMatchObject({ outcome: 'APPLIED' });

    expect(prisma.finCard.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'card-visa', userId: 'user-1', isActive: true },
      }),
    );
    expect(cardPaymentImport.execute).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        cardId: 'card-visa',
        sourceAccountId: 'account-bhd',
        status: 'CONFIRMED',
      }),
    );
  });

  it('deja en revisión un pago confirmado si la tarjeta no existe o no es de crédito', async () => {
    const missing = setup({ cards: [] });
    const unconfirmed: RoutedSignal = {
      ...cardPaymentSignal,
      payload: {
        ...cardPaymentSignal.payload,
        transaction: {
          ...cardPaymentSignal.payload.transaction,
          last4: '6506',
          bankStatusNormalized: undefined,
        },
      },
    };

    await expect(
      missing.consumer.consumeResolved({
        signal: unconfirmed,
        override: { confirmedByUser: true },
      }),
    ).resolves.toMatchObject({
      outcome: 'REVIEW_REQUIRED',
      reason: 'CARD_PAYMENT_CARD_NOT_FOUND',
    });

    const debit = setup({
      chosenCard: {
        id: 'card-visa',
        type: 'DEBIT',
        balances: [{ currency: 'DOP' }],
      },
    });
    await expect(
      debit.consumer.consumeResolved({
        signal: unconfirmed,
        override: {
          confirmedByUser: true,
          destination: { cardId: 'card-visa' },
        },
      }),
    ).resolves.toMatchObject({
      outcome: 'REVIEW_REQUIRED',
      reason: 'CARD_PAYMENT_CARD_NOT_CREDIT',
    });
    expect(debit.cardPaymentImport.execute).not.toHaveBeenCalled();
  });

  it('usa la tarjeta elegida en un pago de tarjeta', async () => {
    const { consumer, cardPaymentImport, prisma } = setup();

    await expect(
      consumer.consumeResolved({
        signal: cardPaymentSignal,
        override: { destination: { cardId: 'card-visa' } },
      }),
    ).resolves.toMatchObject({ outcome: 'APPLIED' });

    expect(prisma.finCard.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'card-visa', userId: 'user-1', isActive: true },
      }),
    );
    expect(cardPaymentImport.execute).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ cardId: 'card-visa' }),
    );
  });

  it('enlaza el reverso con el original elegido', async () => {
    const { consumer, reverseTransaction, prisma } = setup();

    await expect(
      consumer.consumeResolved({
        signal: reversalSignal,
        override: { originalTransactionId: 'purchase-1' },
      }),
    ).resolves.toMatchObject({
      outcome: 'APPLIED',
      domainReferences: [{ id: 'purchase-1' }],
    });

    expect(prisma.finTransaction.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'purchase-1', userId: 'user-1' },
      }),
    );
    expect(reverseTransaction.execute).toHaveBeenCalledWith(
      'user-1',
      'purchase-1',
      expect.objectContaining({ reversalSignalId: 'email-message-4' }),
    );
    expect(prisma.finSignalImport.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ status: 'REVERSED' }),
      }),
    );
  });

  it('deja en revisión un original no confirmado', async () => {
    const { consumer, reverseTransaction } = setup({
      chosenOriginal: { ...confirmedPurchase, status: 'PENDING' },
    });

    await expect(
      consumer.consumeResolved({
        signal: reversalSignal,
        override: { originalTransactionId: 'purchase-1' },
      }),
    ).resolves.toMatchObject({
      outcome: 'REVIEW_REQUIRED',
      reason: 'REVERSAL_ORIGINAL_NOT_CONFIRMED',
    });
    expect(reverseTransaction.execute).not.toHaveBeenCalled();
  });

  it('rechaza un original que no existe sin tocar el ledger', async () => {
    const { consumer, reverseTransaction } = setup({ chosenOriginal: null });

    await expect(
      consumer.consumeResolved({
        signal: reversalSignal,
        override: { originalTransactionId: 'missing' },
      }),
    ).resolves.toMatchObject({
      outcome: 'REVIEW_REQUIRED',
      reason: 'REVERSAL_ORIGINAL_NOT_FOUND',
    });
    expect(reverseTransaction.execute).not.toHaveBeenCalled();
  });

  it('no reaplica un reverso si el import ya se descartó', async () => {
    const pendingRow = {
      signalId: 'email-message-4',
      sourceEmailMessageId: 'message-4',
      createdAt: new Date('2026-11-02T10:00:00.000Z'),
      candidate: reversalSignal.payload,
    };
    const { consumer, reverseTransaction, executeRaw } = setup({
      priorStatus: null,
      pendingReversals: [pendingRow],
      pendingReversalStatus: 'DISMISSED',
    });

    await expect(consumer.consume(purchaseSignal)).resolves.toMatchObject({
      outcome: 'APPLIED',
    });

    expect(executeRaw).toHaveBeenCalled();
    expect(reverseTransaction.execute).not.toHaveBeenCalled();
  });

  it('no acepta un original ya compensado que no encaja', async () => {
    const { consumer, reverseTransaction } = setup({
      chosenOriginal: {
        ...confirmedPurchase,
        status: 'REVERSED',
        currency: 'USD',
      },
    });

    await expect(
      consumer.consumeResolved({
        signal: reversalSignal,
        override: { originalTransactionId: 'purchase-1' },
      }),
    ).resolves.toMatchObject({
      outcome: 'REVIEW_REQUIRED',
      reason: 'REVERSAL_CURRENCY_MISMATCH',
    });
    expect(reverseTransaction.execute).not.toHaveBeenCalled();
  });

  it('no vuelve a pedir el bloqueo al reintentar un reverso durante una resolución', async () => {
    const pendingRow = {
      signalId: 'email-message-4',
      sourceEmailMessageId: 'message-4',
      createdAt: new Date('2026-11-02T10:00:00.000Z'),
      candidate: reversalSignal.payload,
    };
    const { consumer, reverseTransaction, executeRaw, ledger } = setup({
      priorStatus: null,
      pendingReversals: [pendingRow],
    });
    ledger.findReverseCandidates.mockResolvedValue([confirmedPurchase]);

    await expect(
      consumer.consumeResolved({
        signal: purchaseSignal,
        override: { destination: { accountId: 'account-bhd' } },
      }),
    ).resolves.toMatchObject({ outcome: 'APPLIED' });

    expect(reverseTransaction.execute).toHaveBeenCalledWith(
      'user-1',
      'purchase-1',
      expect.objectContaining({ reversalSignalId: 'email-message-4' }),
    );
    expect(executeRaw).not.toHaveBeenCalled();
  });

  it('no reimporta un import descartado por una persona', async () => {
    const { consumer, importTransaction } = setup({
      priorStatus: 'DISMISSED',
    });

    await expect(consumer.consume(purchaseSignal)).resolves.toMatchObject({
      outcome: 'REJECTED',
      reason: 'IMPORT_DISMISSED_BY_USER',
    });
    expect(importTransaction.execute).not.toHaveBeenCalled();
  });
});
