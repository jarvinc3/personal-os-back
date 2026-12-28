type MockFn = jest.Mock<any, any>;

export type PrismaMock = {
  user: {
    findUnique: MockFn;
    update: MockFn;
    delete: MockFn;
  };
  module: {
    findUnique: MockFn;
  };
  userModule: {
    findUnique: MockFn;
    findFirst: MockFn;
    upsert: MockFn;
  };
  aiInference: {
    count: MockFn;
    deleteMany: MockFn;
    create: MockFn;
    aggregate: MockFn;
  };
  aiConversation: {
    findMany: MockFn;
    findFirst: MockFn;
    create: MockFn;
    updateMany: MockFn;
    deleteMany: MockFn;
    count: MockFn;
  };
  aiConversationMessage: {
    create: MockFn;
  };
  aiAction: {
    create: MockFn;
    findFirst: MockFn;
    findMany: MockFn;
    updateMany: MockFn;
    count: MockFn;
    deleteMany: MockFn;
  };
  aiMemory: {
    findFirst: MockFn;
    findMany: MockFn;
    create: MockFn;
    update: MockFn;
    updateMany: MockFn;
    count: MockFn;
    delete: MockFn;
    deleteMany: MockFn;
  };
  aiViewSuggestion: {
    findMany: MockFn;
    createManyAndReturn: MockFn;
    findFirst: MockFn;
    updateMany: MockFn;
    count: MockFn;
    deleteMany: MockFn;
  };
  aiKnowledgeObservation: {
    aggregate: MockFn;
    findMany: MockFn;
    update: MockFn;
  };
  aiHumanVerification: {
    aggregate: MockFn;
    findMany: MockFn;
    findFirst: MockFn;
    create: MockFn;
    createMany: MockFn;
    update: MockFn;
  };
  aiConsentEvent: {
    aggregate: MockFn;
    findMany: MockFn;
    update: MockFn;
    create: MockFn;
  };
  aiDataset: {
    upsert: MockFn;
  };
  aiDatasetItem: {
    findMany: MockFn;
    findFirst: MockFn;
    createMany: MockFn;
    deleteMany: MockFn;
    groupBy: MockFn;
  };
  aiEmailMessage: {
    findMany: MockFn;
    findFirst: MockFn;
    updateMany: MockFn;
    updateManyAndReturn: MockFn;
    deleteMany: MockFn;
  };
  aiEmailClassification: {
    findMany: MockFn;
    createMany: MockFn;
    deleteMany: MockFn;
  };
  aiSignal: {
    createMany: MockFn;
  };
  aiSignalEvidence: {
    createMany: MockFn;
  };
  userAiSettings: {
    findMany: MockFn;
    findUnique: MockFn;
    upsert: MockFn;
  };
  aiAnalysisRun: {
    create: MockFn;
    findMany: MockFn;
    update: MockFn;
    deleteMany: MockFn;
  };
  aiKnowledge: {
    findMany: MockFn;
    findFirst: MockFn;
    deleteMany: MockFn;
    createMany: MockFn;
    update: MockFn;
    updateMany: MockFn;
  };
  notification: {
    create: MockFn;
    update: MockFn;
    findMany: MockFn;
    count: MockFn;
    updateMany: MockFn;
  };
  pushToken: {
    upsert: MockFn;
    updateMany: MockFn;
    findMany: MockFn;
    count: MockFn;
  };
  idempotencyKey: {
    findUnique: MockFn;
    create: MockFn;
    update: MockFn;
    delete: MockFn;
    deleteMany: MockFn;
  };
  finAccount: {
    findMany: MockFn;
    findFirst: MockFn;
    create: MockFn;
    update: MockFn;
    updateMany: MockFn;
    deleteMany: MockFn;
    count: MockFn;
  };
  finInstitution: {
    findMany: MockFn;
    findFirst: MockFn;
    create: MockFn;
    updateMany: MockFn;
    deleteMany: MockFn;
    count: MockFn;
  };
  finInstitutionCatalog: {
    findMany: MockFn;
  };
  finExchangeRate: {
    findMany: MockFn;
    findUnique: MockFn;
    upsert: MockFn;
  };
  finTransaction: {
    findMany: MockFn;
    findFirst: MockFn;
    count: MockFn;
    create: MockFn;
    groupBy: MockFn;
    aggregate: MockFn;
    update: MockFn;
    updateMany: MockFn;
    deleteMany: MockFn;
  };
  finSignalImport: {
    count: MockFn;
    deleteMany: MockFn;
  };
  finCard: {
    findMany: MockFn;
    findFirst: MockFn;
    create: MockFn;
    updateMany: MockFn;
    deleteMany: MockFn;
    count: MockFn;
  };
  finLoan: {
    findMany: MockFn;
    findFirst: MockFn;
    create: MockFn;
    updateMany: MockFn;
    deleteMany: MockFn;
    count: MockFn;
  };
  finLoanInstallment: {
    findMany: MockFn;
    findFirst: MockFn;
    create: MockFn;
    createMany: MockFn;
    update: MockFn;
    updateMany: MockFn;
    delete: MockFn;
    deleteMany: MockFn;
    upsert: MockFn;
    count: MockFn;
  };
  finReceivable: {
    findMany: MockFn;
    findFirst: MockFn;
    create: MockFn;
    updateMany: MockFn;
    deleteMany: MockFn;
    count: MockFn;
  };
  finSavingsGoal: {
    findMany: MockFn;
    findFirst: MockFn;
    findUnique: MockFn;
    create: MockFn;
    updateMany: MockFn;
    deleteMany: MockFn;
    count: MockFn;
  };
  finCardBalance: {
    findMany: MockFn;
    findFirst: MockFn;
    count: MockFn;
  };
  finCardStatement: {
    findMany: MockFn;
    findFirst: MockFn;
    findUnique: MockFn;
    create: MockFn;
    createMany: MockFn;
    update: MockFn;
    updateMany: MockFn;
    delete: MockFn;
    deleteMany: MockFn;
    upsert: MockFn;
    count: MockFn;
  };
  finCategory: {
    findMany: MockFn;
    findFirst: MockFn;
    deleteMany: MockFn;
    count: MockFn;
  };
  finStatementImport: {
    create: MockFn;
    findFirst: MockFn;
    findMany: MockFn;
    update: MockFn;
    updateMany: MockFn;
    delete: MockFn;
    deleteMany: MockFn;
    count: MockFn;
  };
  finSubscription: {
    findMany: MockFn;
    findFirst: MockFn;
    create: MockFn;
    update: MockFn;
    updateMany: MockFn;
    deleteMany: MockFn;
    count: MockFn;
  };
  finSubscriptionPayment: {
    findMany: MockFn;
    deleteMany: MockFn;
  };
  finSubscriptionAlertDismissal: {
    findMany: MockFn;
    deleteMany: MockFn;
  };
  finStatementImportLine: {
    createMany: MockFn;
    update: MockFn;
    updateMany: MockFn;
    deleteMany: MockFn;
  };
  finBudget: {
    findMany: MockFn;
    findFirst: MockFn;
    count: MockFn;
    create: MockFn;
    updateMany: MockFn;
    deleteMany: MockFn;
  };
  finBudgetCategory: {
    findMany: MockFn;
    createMany: MockFn;
    deleteMany: MockFn;
  };
  finReceivablePayment: {
    findMany: MockFn;
    deleteMany: MockFn;
  };
  finReceivableShare: {
    findUnique: MockFn;
    findFirst: MockFn;
    findMany: MockFn;
    create: MockFn;
    updateMany: MockFn;
  };
  finReceivableShareItem: {
    createMany: MockFn;
    deleteMany: MockFn;
  };
  finSavingsGoalContribution: {
    findMany: MockFn;
    deleteMany: MockFn;
  };
  finDeletionJournal: {
    create: MockFn;
    findFirst: MockFn;
    findMany: MockFn;
    updateMany: MockFn;
    deleteMany: MockFn;
  };
  finInstrumentEvent: {
    create: MockFn;
    findMany: MockFn;
  };
  finReconciliation: {
    findMany: MockFn;
    findFirst: MockFn;
    findFirstOrThrow: MockFn;
    create: MockFn;
    delete: MockFn;
    deleteMany: MockFn;
    count: MockFn;
  };
  finMerchant: {
    findMany: MockFn;
    findFirst: MockFn;
    create: MockFn;
    createMany: MockFn;
    update: MockFn;
    updateMany: MockFn;
    count: MockFn;
    deleteMany: MockFn;
  };
  finRecurringPattern: {
    findMany: MockFn;
    findFirst: MockFn;
    updateMany: MockFn;
    deleteMany: MockFn;
    count: MockFn;
  };
  finMerchantDuplicateDismissal: {
    findMany: MockFn;
    create: MockFn;
    upsert: MockFn;
    createMany: MockFn;
    deleteMany: MockFn;
  };
  finMerchantAlias: {
    findMany: MockFn;
    create: MockFn;
    createMany: MockFn;
    deleteMany: MockFn;
    count: MockFn;
  };
  finReconciliationAdjustment: {
    findMany: MockFn;
    create: MockFn;
    deleteMany: MockFn;
  };
  finBalanceDrift: {
    findMany: MockFn;
    findFirst: MockFn;
    create: MockFn;
    update: MockFn;
    updateMany: MockFn;
    deleteMany: MockFn;
    count: MockFn;
  };
  domainEventOutbox: {
    create: MockFn;
    createMany: MockFn;
    findFirst: MockFn;
    findUnique: MockFn;
    findMany: MockFn;
    updateMany: MockFn;
    updateManyAndReturn: MockFn;
    update: MockFn;
  };
  authDeletionOutbox: {
    create: MockFn;
    findUnique: MockFn;
    findFirst: MockFn;
    update: MockFn;
    updateMany: MockFn;
  };
  $queryRaw: MockFn;
  $transaction: MockFn;
  $connect: MockFn;
  $disconnect: MockFn;
};

function createTransactionClient(prismaMock: PrismaMock) {
  return {
    $queryRaw: jest.fn().mockResolvedValue([]),
    $executeRaw: jest.fn().mockResolvedValue(0),
    // The knowledge projection reads the same rows the tests configure at root.
    aiKnowledgeObservation: {
      aggregate: prismaMock.aiKnowledgeObservation.aggregate,
      findMany: prismaMock.aiKnowledgeObservation.findMany,
      update: prismaMock.aiKnowledgeObservation.update,
    },
    aiHumanVerification: {
      aggregate: prismaMock.aiHumanVerification.aggregate,
      findMany: prismaMock.aiHumanVerification.findMany,
      findFirst: prismaMock.aiHumanVerification.findFirst,
      create: prismaMock.aiHumanVerification.create,
      createMany: prismaMock.aiHumanVerification.createMany,
      update: prismaMock.aiHumanVerification.update,
    },
    aiConsentEvent: {
      aggregate: prismaMock.aiConsentEvent.aggregate,
      findMany: prismaMock.aiConsentEvent.findMany,
      create: prismaMock.aiConsentEvent.create,
      update: prismaMock.aiConsentEvent.update,
    },
    aiDataset: {
      upsert: prismaMock.aiDataset.upsert,
    },
    aiDatasetItem: {
      findMany: prismaMock.aiDatasetItem.findMany,
      createMany: prismaMock.aiDatasetItem.createMany,
      deleteMany: prismaMock.aiDatasetItem.deleteMany,
      groupBy: prismaMock.aiDatasetItem.groupBy,
    },
    aiEmailMessage: {
      findMany: prismaMock.aiEmailMessage.findMany,
      updateMany: prismaMock.aiEmailMessage.updateMany,
      updateManyAndReturn: prismaMock.aiEmailMessage.updateManyAndReturn,
      deleteMany: prismaMock.aiEmailMessage.deleteMany,
    },
    aiEmailClassification: {
      findMany: prismaMock.aiEmailClassification.findMany,
      createMany: prismaMock.aiEmailClassification.createMany,
      deleteMany: prismaMock.aiEmailClassification.deleteMany,
    },
    aiSignal: {
      createMany: prismaMock.aiSignal.createMany,
    },
    aiSignalEvidence: {
      createMany: prismaMock.aiSignalEvidence.createMany,
    },
    userAiSettings: {
      findMany: prismaMock.userAiSettings.findMany,
      findUnique: prismaMock.userAiSettings.findUnique,
      upsert: prismaMock.userAiSettings.upsert,
    },
    aiAnalysisRun: {
      create: prismaMock.aiAnalysisRun.create,
      findMany: prismaMock.aiAnalysisRun.findMany,
      update: prismaMock.aiAnalysisRun.update,
      deleteMany: prismaMock.aiAnalysisRun.deleteMany,
    },
    aiKnowledge: {
      findMany: prismaMock.aiKnowledge.findMany,
      findFirst: prismaMock.aiKnowledge.findFirst,
      deleteMany: prismaMock.aiKnowledge.deleteMany,
      createMany: prismaMock.aiKnowledge.createMany,
      update: prismaMock.aiKnowledge.update,
      updateMany: prismaMock.aiKnowledge.updateMany,
    },
    // The delete flows read the entity and remove it inside the transaction,
    // so those models share the root mock: a test configures and asserts in
    // one place.
    finAccount: {
      findFirst: prismaMock.finAccount.findFirst,
      findMany: jest.fn().mockResolvedValue([]),
      create: prismaMock.finAccount.create,
      update: jest.fn().mockResolvedValue({}),
      updateMany: prismaMock.finAccount.updateMany,
      deleteMany: prismaMock.finAccount.deleteMany,
    },
    finCard: {
      findFirst: prismaMock.finCard.findFirst,
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: prismaMock.finCard.deleteMany,
    },
    finInstitution: {
      findFirst: prismaMock.finInstitution.findFirst,
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: prismaMock.finInstitution.deleteMany,
      count: prismaMock.finInstitution.count,
    },
    finLoan: {
      findFirst: prismaMock.finLoan.findFirst,
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
      deleteMany: prismaMock.finLoan.deleteMany,
    },
    finReceivable: {
      findFirst: prismaMock.finReceivable.findFirst,
      findMany: jest.fn().mockResolvedValue([]),
      findUniqueOrThrow: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
      deleteMany: prismaMock.finReceivable.deleteMany,
    },
    finCategory: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finReceivablePayment: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finReceivableShare: {
      findUnique: prismaMock.finReceivableShare.findUnique,
      findFirst: prismaMock.finReceivableShare.findFirst,
      findMany: jest.fn().mockResolvedValue([]),
      create: prismaMock.finReceivableShare.create,
      updateMany: prismaMock.finReceivableShare.updateMany,
    },
    finReceivableShareItem: {
      createMany: prismaMock.finReceivableShareItem.createMany,
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finSavingsGoalContribution: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finDeletionJournal: {
      create: prismaMock.finDeletionJournal.create,
      updateMany: prismaMock.finDeletionJournal.updateMany,
    },
    finInstrumentEvent: {
      create: jest.fn().mockResolvedValue({ id: 'event-1' }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    finReconciliation: {
      findFirst: prismaMock.finReconciliation.findFirst,
      findFirstOrThrow: prismaMock.finReconciliation.findFirstOrThrow,
      create: prismaMock.finReconciliation.create,
      delete: prismaMock.finReconciliation.delete,
      deleteMany: prismaMock.finReconciliation.deleteMany,
      count: prismaMock.finReconciliation.count,
    },
    finReconciliationAdjustment: {
      create: prismaMock.finReconciliationAdjustment.create,
      deleteMany: prismaMock.finReconciliationAdjustment.deleteMany,
    },
    finBalanceDrift: {
      findMany: prismaMock.finBalanceDrift.findMany,
      findFirst: prismaMock.finBalanceDrift.findFirst,
      create: prismaMock.finBalanceDrift.create,
      update: prismaMock.finBalanceDrift.update,
      updateMany: prismaMock.finBalanceDrift.updateMany,
      deleteMany: prismaMock.finBalanceDrift.deleteMany,
      count: prismaMock.finBalanceDrift.count,
    },
    finMerchant: {
      findMany: prismaMock.finMerchant.findMany,
      findFirst: prismaMock.finMerchant.findFirst,
      create: prismaMock.finMerchant.create,
      createMany: prismaMock.finMerchant.createMany,
      update: prismaMock.finMerchant.update,
      updateMany: prismaMock.finMerchant.updateMany,
      count: prismaMock.finMerchant.count,
      delete: jest.fn().mockResolvedValue({}),
      deleteMany: prismaMock.finMerchant.deleteMany,
    },
    // El diario de borrados repone las filas por el nombre del modelo, en un
    // lote por modelo.
    FinMerchant: { createMany: prismaMock.finMerchant.createMany },
    FinMerchantAlias: { createMany: prismaMock.finMerchantAlias.createMany },
    FinMerchantDuplicateDismissal: {
      createMany: prismaMock.finMerchantDuplicateDismissal.createMany,
    },
    FinTransaction: { updateMany: prismaMock.finTransaction.updateMany },
    FinRecurringPattern: {
      updateMany: prismaMock.finRecurringPattern.updateMany,
    },
    finMerchantAlias: {
      findMany: prismaMock.finMerchantAlias.findMany,
      create: prismaMock.finMerchantAlias.create,
      createMany: prismaMock.finMerchantAlias.createMany,
      deleteMany: prismaMock.finMerchantAlias.deleteMany,
      count: prismaMock.finMerchantAlias.count,
    },
    finRecurringPattern: {
      findMany: prismaMock.finRecurringPattern.findMany,
      findFirst: prismaMock.finRecurringPattern.findFirst,
      updateMany: prismaMock.finRecurringPattern.updateMany,
      deleteMany: prismaMock.finRecurringPattern.deleteMany,
    },
    finMerchantDuplicateDismissal: {
      findMany: prismaMock.finMerchantDuplicateDismissal.findMany,
      upsert: prismaMock.finMerchantDuplicateDismissal.upsert,
      createMany: prismaMock.finMerchantDuplicateDismissal.createMany,
      deleteMany: prismaMock.finMerchantDuplicateDismissal.deleteMany,
    },
    finCardBalance: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      upsert: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finCardStatement: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finStatementImport: {
      create: jest.fn().mockResolvedValue({ id: 'import-1' }),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      delete: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finStatementImportLine: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finLoanInstallment: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finSavingsGoal: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finBudget: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn(),
      updateMany: prismaMock.finBudget.updateMany,
      deleteMany: prismaMock.finBudget.deleteMany,
    },
    finBudgetCategory: {
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finSubscription: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'sub-1' }),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finSubscriptionPayment: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finSubscriptionAlertDismissal: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finSubscription: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      deleteMany: prismaMock.finSubscription.deleteMany,
      count: prismaMock.finSubscription.count,
    },
    finSubscriptionPayment: {
      deleteMany: prismaMock.finSubscriptionPayment.deleteMany,
    },
    finSubscriptionAlertDismissal: {
      deleteMany: prismaMock.finSubscriptionAlertDismissal.deleteMany,
    },
    finStatementImport: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finCardStatement: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finSignalImport: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finTransaction: {
      create: jest.fn().mockResolvedValue({
        id: 'tx-1',
        userId: 'user-123',
        accountId: 'acc-1',
        cardId: null,
        type: 'DEBIT',
        amount: { toString: () => '50.00' },
        ledgerAmount: { toString: () => '50.00' },
        amountBaseCurrency: { toString: () => '50.00' },
        currency: 'DOP',
        ledgerCurrency: 'DOP',
        exchangeRate: { toString: () => '1' },
        merchant: null,
        description: null,
        transactionDate: new Date(),
        status: 'CONFIRMED',
        source: 'MANUAL',
        categoryId: null,
        notes: null,
        transferGroupId: null,
        linkedTransactionId: null,
        createdAt: new Date(),
        account: { id: 'acc-1', name: 'Main' },
        card: null,
      }),
      findFirst: prismaMock.finTransaction.findFirst,
      findMany: prismaMock.finTransaction.findMany,
      update: prismaMock.finTransaction.update,
      updateMany: prismaMock.finTransaction.updateMany,
      deleteMany: prismaMock.finTransaction.deleteMany,
    },
    domainEventOutbox: {
      create: jest.fn().mockResolvedValue({ id: 'out-1' }),
      createMany: prismaMock.domainEventOutbox.createMany,
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      updateManyAndReturn: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
    },
    authDeletionOutbox: {
      create: jest.fn().mockResolvedValue({ id: 'oob-1' }),
      update: jest.fn(),
    },
    user: {
      delete: jest.fn().mockResolvedValue({ id: 'user-123' }),
    },
    userModule: {
      findUnique: prismaMock.userModule.findUnique,
      update: jest.fn().mockResolvedValue({}),
    },
  };
}

type IdempotencyRow = {
  id: string;
  userId: string;
  key: string;
  method: string;
  path: string;
  requestHash: string;
  status: string;
  responseStatus: number | null;
  responseBody: string | null;
  createdAt: Date;
  expiresAt: Date;
};

type IdempotencyRowInput = Omit<
  IdempotencyRow,
  'id' | 'createdAt' | 'responseStatus' | 'responseBody'
>;

/** In-memory stand-in for the idempotency_keys table in e2e tests. */
function createIdempotencyKeyMock() {
  const rows = new Map<string, IdempotencyRow>();
  let sequence = 0;
  const rowKey = (userId: string, key: string): string => `${userId}:${key}`;

  return {
    findUnique: jest.fn(
      (args: { where: { userId_key: { userId: string; key: string } } }) =>
        Promise.resolve(
          rows.get(
            rowKey(args.where.userId_key.userId, args.where.userId_key.key),
          ) ?? null,
        ),
    ),
    create: jest.fn(({ data: rowInput }: { data: IdempotencyRowInput }) => {
      const key = rowKey(rowInput.userId, rowInput.key);
      if (rows.has(key)) {
        return Promise.reject(
          Object.assign(new Error('Unique constraint failed'), {
            code: 'P2002',
          }),
        );
      }
      sequence += 1;
      const row: IdempotencyRow = {
        id: `idem-${sequence}`,
        ...rowInput,
        responseStatus: null,
        responseBody: null,
        createdAt: new Date(),
      };
      rows.set(key, row);
      return Promise.resolve(row);
    }),
    update: jest.fn(
      ({
        where,
        data: rowPatch,
      }: {
        where: { userId_key: { userId: string; key: string } };
        data: Partial<IdempotencyRow>;
      }) => {
        const key = rowKey(where.userId_key.userId, where.userId_key.key);
        const existingRow = rows.get(key);
        if (!existingRow) {
          return Promise.reject(
            Object.assign(new Error('Record not found'), { code: 'P2025' }),
          );
        }
        const updatedRow = { ...existingRow, ...rowPatch };
        rows.set(key, updatedRow);
        return Promise.resolve(updatedRow);
      },
    ),
    delete: jest.fn((args: { where: { id: string } }) => {
      for (const [key, row] of rows) {
        if (row.id === args.where.id) {
          rows.delete(key);
          return Promise.resolve(row);
        }
      }
      return Promise.reject(
        Object.assign(new Error('Record not found'), { code: 'P2025' }),
      );
    }),
    deleteMany: jest.fn((args: { where: { userId: string; key: string } }) => {
      const removed = rows.delete(rowKey(args.where.userId, args.where.key));
      return Promise.resolve({ count: removed ? 1 : 0 });
    }),
  };
}

export function createPrismaMock(): PrismaMock {
  const client = {
    user: {
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    module: {
      findUnique: jest.fn(),
    },
    userModule: {
      findUnique: jest.fn(),
      findFirst: jest.fn().mockResolvedValue({
        id: 'um-finance',
        isEnabled: true,
      }),
      upsert: jest.fn(),
    },
    aiInference: {
      create: jest.fn().mockResolvedValue({ id: 'ai-inference-1' }),
      count: jest.fn().mockResolvedValue(0),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      aggregate: jest.fn().mockResolvedValue({ _sum: { costUsd: null } }),
    },
    aiConversation: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({
        id: 'conversation-1',
        title: 'Nueva conversación',
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    aiConversationMessage: {
      create: jest.fn().mockResolvedValue({ id: 'message-1' }),
    },
    aiAction: {
      create: jest.fn().mockResolvedValue({ id: 'action-1' }),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    aiMemory: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 'memory-1' }),
      update: jest.fn().mockResolvedValue({ id: 'memory-1' }),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
      delete: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    aiViewSuggestion: {
      findMany: jest.fn().mockResolvedValue([]),
      createManyAndReturn: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    aiKnowledgeObservation: {
      aggregate: jest.fn().mockResolvedValue({ _max: { sequence: null } }),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
    },
    aiHumanVerification: {
      aggregate: jest.fn().mockResolvedValue({ _max: { sequence: null } }),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ sequence: 1n }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      update: jest.fn().mockResolvedValue({}),
    },
    aiConsentEvent: {
      aggregate: jest.fn().mockResolvedValue({ _max: { sequence: null } }),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({}),
    },
    aiDataset: {
      upsert: jest.fn().mockResolvedValue({ id: 'dataset-1' }),
    },
    aiDatasetItem: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    aiEmailMessage: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      updateManyAndReturn: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    aiEmailClassification: {
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    aiSignal: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    aiSignalEvidence: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    userAiSettings: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({}),
    },
    aiAnalysisRun: {
      create: jest
        .fn()
        .mockImplementation((command: { data: object }) =>
          Promise.resolve({ ...command.data, id: 'run-1' }),
        ),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    aiKnowledge: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    notification: {
      create: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn(),
    },
    pushToken: {
      upsert: jest.fn(),
      updateMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
    idempotencyKey: createIdempotencyKeyMock(),
    finAccount: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finInstitution: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      findFirst: jest
        .fn()
        .mockImplementation(
          (args: { where?: { id?: string; userId?: string } }) =>
            Promise.resolve({
              id: args?.where?.id ?? 'inst-1',
              userId: args?.where?.userId ?? 'user-123',
              name: 'Bank',
              isActive: true,
            }),
        ),
      create: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finInstitutionCatalog: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    finExchangeRate: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn(),
    },
    finCard: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finLoan: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finLoanInstallment: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      delete: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      upsert: jest.fn().mockResolvedValue({}),
      count: jest.fn().mockResolvedValue(0),
    },
    finLoanPrepayment: {
      create: jest.fn().mockResolvedValue({ id: 'prepay-1' }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    finReceivable: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finSavingsGoal: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finCardBalance: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
    },
    finCardStatement: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      delete: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      upsert: jest.fn().mockResolvedValue({}),
      count: jest.fn().mockResolvedValue(0),
    },
    finStatementImport: {
      create: jest.fn().mockResolvedValue({ id: 'import-1' }),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      delete: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finStatementImportLine: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finCategory: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finBudget: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finBudgetCategory: {
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finSubscription: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'sub-1' }),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finSubscriptionPayment: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finSubscriptionAlertDismissal: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finTransaction: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      groupBy: jest.fn().mockResolvedValue([]),
      aggregate: jest.fn().mockResolvedValue({ _sum: { ledgerAmount: null } }),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finSignalImport: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finReceivablePayment: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finReceivableShare: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finReceivableShareItem: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finSavingsGoalContribution: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finDeletionJournal: {
      create: jest.fn().mockResolvedValue({ id: 'journal-1' }),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finInstrumentEvent: {
      create: jest.fn().mockResolvedValue({ id: 'event-1' }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    finReconciliation: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      findFirstOrThrow: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finMerchant: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'merchant-1' }),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
      delete: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    finMerchantAlias: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 'alias-1' }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finRecurringPattern: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    finMerchantDuplicateDismissal: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 'dismissal-1' }),
      upsert: jest.fn().mockResolvedValue({ id: 'dismissal-1' }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finReconciliationAdjustment: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    finBalanceDrift: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      count: jest.fn().mockResolvedValue(0),
    },
    // Root-level model used by OutboxRelay.processBatch after the commit wake.
    domainEventOutbox: {
      create: jest.fn().mockResolvedValue({ id: 'out-1' }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      updateManyAndReturn: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
    },
    authDeletionOutbox: {
      create: jest.fn().mockResolvedValue({ id: 'oob-1' }),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    $queryRaw: jest.fn().mockResolvedValue([]),
    $transaction: jest.fn(),
    $connect: jest.fn(),
    $disconnect: jest.fn(),
  };

  client.$transaction.mockImplementation(async (arg: unknown) => {
    if (typeof arg === 'function') {
      return arg(createTransactionClient(client));
    }
    return Promise.all(arg as Promise<unknown>[]);
  });

  return client;
}
