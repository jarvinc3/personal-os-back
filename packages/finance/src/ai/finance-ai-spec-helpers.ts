import type { FinanceFacade } from '../finance.facade';

/** Ids de las filas dobles, con forma de UUID como los del API. */
export const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
export const OTHER_ACCOUNT_ID = '22222222-2222-4222-8222-222222222222';
export const CARD_ID = '33333333-3333-4333-8333-333333333333';
export const CATEGORY_ID = '44444444-4444-4444-8444-444444444444';
export const TRANSACTION_ID = '55555555-5555-4555-8555-555555555555';
export const SAVINGS_GOAL_ID = '66666666-6666-4666-8666-666666666666';
export const LOAN_ID = '77777777-7777-4777-8777-777777777777';
export const INSTALLMENT_ID = '88888888-8888-4888-8888-888888888888';
export const RECEIVABLE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const ALLOCATION_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const PAYMENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
export const SUBSCRIPTION_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
export const MERCHANT_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
export const OTHER_MERCHANT_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
export const PATTERN_ID = 'pattern-1';
export const INSTITUTION_ID = 'institution-1';
export const INSTITUTION_UUID = '67676767-6767-4767-8767-676767676767';
export const RECONCILIATION_ID = '78787878-7878-4787-8787-787878787878';
export const IMPORT_REVIEW_ID = '89898989-8989-4899-8989-898989898989';
export const STATEMENT_IMPORT_ID = '3f3f3f3f-3f3f-4f3f-8f3f-3f3f3f3f3f3f';
export const STATEMENT_LINE_ID = '4f4f4f4f-4f4f-4f4f-8f4f-4f4f4f4f4f4f';
export const OTHER_STATEMENT_LINE_ID = '5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5f5f5f';
export const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';
export const INSTITUTION_UUID = '12121212-1212-4212-8212-121212121212';
export const BUDGET_ID = '6a6a6a6a-6a6a-4a6a-8a6a-6a6a6a6a6a6a';
export const PATTERN_UUID = '7b7b7b7b-7b7b-4b7b-8b7b-7b7b7b7b7b7b';

/** Una cuenta mapeada por la fachada, con su institución y su saldo. */
export function fakeAccount(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: ACCOUNT_ID,
    institutionId: INSTITUTION_UUID,
    institutionName: 'Banco Uno',
    institutionLogoUrl: null,
    institutionColor: null,
    name: 'Ahorro',
    type: 'SAVINGS',
    currency: 'DOP',
    accountNumberLast4: '1234',
    isDefaultForInstitution: false,
    balance: '1000.00',
    earmarkedAmount: '0.00',
    freeBalance: '1000.00',
    color: null,
    isActive: true,
    createdAt: '2026-01-15T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

/** Una tarjeta mapeada por la fachada, con sus saldos por moneda. */
export function fakeCardDetail(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: CARD_ID,
    institutionId: INSTITUTION_UUID,
    institutionName: 'Banco Uno',
    institutionLogoUrl: null,
    institutionColor: null,
    networkLogoUrl: null,
    accountId: null,
    accountName: null,
    name: 'Visa Oro',
    type: 'CREDIT',
    network: 'VISA',
    lastFour: '4242',
    statementClosingDay: 15,
    paymentDueDay: 5,
    nextStatementDate: '2026-12-15',
    nextPaymentDueDate: '2027-01-05',
    color: null,
    isActive: true,
    balances: [
      {
        id: 'balance-1',
        currency: 'DOP',
        balance: '500.00',
        creditLimit: '5000.00',
        availableCredit: '4500.00',
      },
    ],
    ...overrides,
  };
}

/** Una institución mapeada por la fachada. */
export function fakeInstitution(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: INSTITUTION_UUID,
    name: 'Banco Uno',
    type: 'bank',
    shortName: 'BU',
    sortOrder: 0,
    domain: 'banco.com.do',
    color: null,
    logoUrl: null,
    country: 'DO',
    isActive: true,
    isSystem: false,
    ...overrides,
  };
}

/** Un presupuesto mapeado por la fachada. */
export function fakeBudgetView(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: BUDGET_ID,
    name: null,
    periodType: 'MONTHLY',
    periodStart: new Date('2026-12-01T00:00:00.000Z'),
    periodEnd: new Date('2026-12-31T00:00:00.000Z'),
    amountLimit: '8000.00',
    amountSpent: '7605.00',
    alertThresholdPct: 80,
    includeChildren: true,
    rollover: 'NONE',
    recurring: false,
    categories: [{ id: CATEGORY_ID, name: 'Súper', color: null, icon: null }],
    category: { name: 'Súper' },
    ...overrides,
  };
}

/** Las dos patas de una transferencia pendiente, como las lee el agente. */
export function fakeTransferOperation(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    transferGroupId: 'group-1',
    legs: [
      {
        id: TRANSACTION_ID,
        type: 'DEBIT',
        legRole: 'SOURCE',
        accountId: ACCOUNT_ID,
        cardId: null,
        accountName: 'Ahorro',
        cardName: null,
        amount: '1000.00',
        currency: 'DOP',
        exchangeRate: null,
        categoryId: null,
        status: 'PENDING',
        transactionDate: '2026-12-05T14:30:00.000Z',
        description: null,
        notes: null,
      },
      {
        id: '56565656-5656-4656-8656-565656565656',
        type: 'CREDIT',
        legRole: 'DESTINATION',
        accountId: OTHER_ACCOUNT_ID,
        cardId: null,
        accountName: 'Corriente',
        cardName: null,
        amount: '1000.00',
        currency: 'DOP',
        exchangeRate: null,
        categoryId: null,
        status: 'PENDING',
        transactionDate: '2026-12-05T14:30:00.000Z',
        description: null,
        notes: null,
      },
    ],
    ...overrides,
  };
}

/** Las dos patas de un pago de tarjeta pendiente. */
export function fakeCardPaymentOperation(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    transferGroupId: 'group-2',
    legs: [
      {
        id: TRANSACTION_ID,
        type: 'CARD_PAYMENT',
        legRole: 'SOURCE',
        accountId: ACCOUNT_ID,
        cardId: null,
        accountName: 'Ahorro',
        cardName: null,
        amount: '500.00',
        currency: 'DOP',
        exchangeRate: null,
        categoryId: null,
        status: 'PENDING',
        transactionDate: '2026-12-05T14:30:00.000Z',
        description: null,
        notes: null,
      },
      {
        id: '57575757-5757-4757-8757-575757575757',
        type: 'CREDIT',
        legRole: 'DESTINATION',
        accountId: null,
        cardId: CARD_ID,
        accountName: null,
        cardName: 'Visa Oro',
        amount: '500.00',
        currency: 'DOP',
        exchangeRate: null,
        categoryId: null,
        status: 'PENDING',
        transactionDate: '2026-12-05T14:30:00.000Z',
        description: null,
        notes: null,
      },
    ],
    ...overrides,
  };
}

/** Un movimiento mapeado por la fachada, con lo mínimo que leen las vistas. */
export function fakeTransaction(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: TRANSACTION_ID,
    accountId: ACCOUNT_ID,
    accountName: 'Ahorro',
    cardId: null,
    cardName: null,
    type: 'DEBIT',
    amount: '450',
    currency: 'DOP',
    status: 'CONFIRMED',
    merchant: 'Súper',
    description: null,
    notes: null,
    categoryId: CATEGORY_ID,
    transactionDate: '2026-12-05T14:30:00.000Z',
    transferToAccountName: null,
    transferToCardName: null,
    transferGroupId: null,
    planningLink: null,
    ...overrides,
  };
}

/** Una meta de ahorro mapeada por la fachada. */
export function fakeSavingsGoal(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: SAVINGS_GOAL_ID,
    userId: 'user-1',
    name: 'Viaje a Japón',
    description: 'Pasajes y hotel',
    targetAmount: '5000.00',
    currentAmount: '1200.00',
    currency: 'DOP',
    targetDate: new Date('2027-06-30T00:00:00.000Z'),
    icon: null,
    color: null,
    accountId: ACCOUNT_ID,
    mode: 'EARMARK',
    spendReducesProgress: true,
    isCompleted: false,
    completedAt: null,
    createdAt: '2026-11-01T12:00:00.000Z',
    updatedAt: '2026-11-01T12:00:00.000Z',
    ...overrides,
  };
}

/** Una asignación de una meta, como la devuelve la fachada. */
export function fakeAllocation(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: ALLOCATION_ID,
    goalId: SAVINGS_GOAL_ID,
    amount: '300.00',
    contributedAt: new Date('2026-12-09T14:00:00.000Z'),
    accountId: ACCOUNT_ID,
    destinationAccountId: null,
    transactionId: null,
    kind: 'CONTRIBUTION',
    transferGroupId: null,
    notes: null,
    createdAt: '2026-12-09T14:00:00.000Z',
    ...overrides,
  };
}

/** Un préstamo mapeado por la fachada, con su cuenta e institución. */
export function fakeLoan(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: LOAN_ID,
    userId: 'user-1',
    institutionId: 'inst-1',
    accountId: ACCOUNT_ID,
    name: 'Carro',
    lenderName: 'Banco Uno',
    originalAmount: '120000.00',
    currentBalance: '75000.00',
    currency: 'DOP',
    installmentAmount: '8500.00',
    installmentFreq: 'MONTHLY',
    totalInstallments: 24,
    paidInstallments: 5,
    nextDueDate: new Date('2027-01-05T00:00:00.000Z'),
    interestRate: '0.1800',
    rateType: 'FIXED',
    insuranceAmount: null,
    lateFeePolicy: null,
    prepaymentPenaltyPct: null,
    disbursementDate: null,
    disbursementAccountId: null,
    disbursementTransactionId: null,
    notes: null,
    isActive: true,
    account: { id: ACCOUNT_ID, name: 'Ahorro' },
    disbursementAccount: null,
    institution: { id: 'inst-1', name: 'Banco Uno' },
    createdAt: '2026-01-05T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
    ...overrides,
  };
}

/** Una cuota de préstamo mapeada por la fachada. */
export function fakeInstallment(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: INSTALLMENT_ID,
    loanId: LOAN_ID,
    installmentNo: 6,
    dueDate: new Date('2027-01-05T00:00:00.000Z'),
    amount: '8500.00',
    principal: '7000.00',
    interest: '1500.00',
    insurance: '0.00',
    fees: '0.00',
    lateFee: '0.00',
    paidAmount: '0.00',
    status: 'PENDING',
    paidAt: null,
    transactionId: null,
    ...overrides,
  };
}

/** Un cobro mapeado por la fachada. */
export function fakeReceivable(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: RECEIVABLE_ID,
    userId: 'user-1',
    debtorName: 'Carlos',
    description: 'Préstamo personal',
    amount: '1500.00',
    paidAmount: '500.00',
    currency: 'DOP',
    dueDate: new Date('2027-01-15T00:00:00.000Z'),
    status: 'PARTIAL',
    creditBalance: '0.00',
    writtenOffAmount: '0.00',
    writtenOffAt: null,
    notes: null,
    ...overrides,
  };
}

/** Un pago de cobro mapeado por la fachada. */
export function fakeReceivablePayment(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: PAYMENT_ID,
    receivableId: RECEIVABLE_ID,
    amount: '500.00',
    appliedAmount: '500.00',
    excessAmount: '0.00',
    excessHandling: null,
    paidAt: new Date('2026-12-09T14:00:00.000Z'),
    accountId: ACCOUNT_ID,
    transactionId: null,
    notes: null,
    ...overrides,
  };
}

/** Una suscripción como la devuelve la fachada. */
export function fakeSubscription(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: SUBSCRIPTION_ID,
    name: 'Netflix',
    normalizedKey: 'netflix',
    domain: 'netflix.com',
    logoUrl: null,
    amount: '900.00',
    currency: 'DOP',
    billingCycle: 'MONTHLY',
    billingInterval: 1,
    anchorDate: '2026-01-15',
    nextBillingDate: '2026-12-15',
    trialEndsAt: null,
    status: 'ACTIVE',
    pausedAt: null,
    cancelledAt: null,
    reminderDaysBefore: 3,
    lastChargeMismatch: false,
    lastPaymentAmount: null,
    lastRemindedFor: null,
    cardId: CARD_ID,
    cardName: 'Visa Oro',
    accountId: null,
    accountName: null,
    categoryId: CATEGORY_ID,
    category: { id: CATEGORY_ID, name: 'Streaming', icon: null, color: null },
    paymentMethod: {
      type: 'CARD',
      id: CARD_ID,
      name: 'Visa Oro',
      institution: 'Banco Uno',
      last4: '4242',
      logoUrl: null,
    },
    manageUrl: null,
    notes: null,
    sourcePatternId: null,
    monthlyEquivalent: '900.00',
    annualEquivalent: '10800.00',
    daysUntil: 5,
    createdAt: '2026-01-15T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

/** Un comercio con su gasto del mes, como lo lista la fachada. */
export function fakeMerchant(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: MERCHANT_ID,
    name: 'Súper Nacional',
    normalizedKey: 'super nacional',
    aliases: ['Super Nacional'],
    categoryId: CATEGORY_ID,
    categorySource: 'MANUAL',
    domain: null,
    logoUrl: null,
    createdAt: '2026-01-15T00:00:00.000Z',
    monthSpend: '4500.00',
    monthMovements: 12,
    possibleDuplicates: 1,
    ...overrides,
  };
}

/** Un patrón de pago recurrente detectado. */
export function fakeRecurringPattern(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: PATTERN_ID,
    merchantId: MERCHANT_ID,
    merchant: 'Spotify',
    merchantName: 'Spotify',
    logoUrl: null,
    categoryId: CATEGORY_ID,
    avgAmount: '300.00',
    currency: 'DOP',
    frequency: 1,
    nextExpectedDate: '2026-12-20',
    lastSeenAt: '2026-11-20T00:00:00.000Z',
    status: 'CONFIRMED',
    kind: 'SUBSCRIPTION',
    confidenceScore: 0.9,
    amountTolerancePct: 5,
    monthlyEquivalent: '300.00',
    annualEquivalent: '3600.00',
    daysUntil: 10,
    ...overrides,
  };
}

/** Un estado de cuenta con sus importes como string. */
export function fakeCardStatement(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: 'statement-1',
    currency: 'DOP',
    cycleStart: '2026-11-21',
    cycleEnd: '2026-12-20',
    dueDate: '2027-01-05',
    closingBalance: '25000.00',
    minimumPayment: '2500.00',
    minimumSource: 'MANUAL',
    paidAmount: '0.00',
    remaining: '25000.00',
    status: 'CLOSED',
    ...overrides,
  };
}

/** Un movimiento dentro de un estado de cuenta, tal como lo devuelve el dominio. */
export function fakeStatementMovement(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: 'movement-1',
    type: 'DEBIT',
    status: 'CONFIRMED',
    amount: '1500.00',
    currency: 'DOP',
    ledgerAmount: '1500.00',
    ledgerCurrency: 'DOP',
    transactionDate: new Date('2026-12-01T14:00:00.000Z'),
    merchant: 'Farmacia',
    description: null,
    transferGroupId: null,
    ...overrides,
  };
}

/** El patrimonio con el desglose por moneda que devuelve la fachada. */
export function fakeBalanceSheet(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const slice = {
    status: 'COMPLETE',
    assets: { accounts: '1000.00', cash: '500.00', receivables: '0.00' },
    liabilities: { creditCards: '500.00', loans: '0.00' },
    totalAssets: '1500.00',
    totalLiabilities: '500.00',
    netWorth: '1000.00',
    byCurrency: [
      {
        currency: 'DOP',
        assets: '1500.00',
        available: '1500.00',
        receivables: '0.00',
        liabilities: '500.00',
        netWorth: '1000.00',
      },
    ],
    issues: [],
  };
  return {
    asOf: '2026-12-10',
    rateDate: '2026-12-10',
    baseCurrency: 'DOP',
    global: slice,
    institutions: [],
    cash: {
      totalBase: '500.00',
      baseCurrency: 'DOP',
      rateDate: '2026-12-10',
      status: 'COMPLETE',
      byCurrency: [],
    },
    breakdown: { byCurrency: [], totals: {} },
    ...overrides,
  };
}

/**
 * Fachada doble para las pruebas de capacidades de Finanzas: cada método es un
 * espía y los datos por defecto son una cuenta, una tarjeta y una categoría.
 */
/** Una conciliación mapeada por la fachada. */
export function fakeReconciliation(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: RECONCILIATION_ID,
    accountId: ACCOUNT_ID,
    cardId: null,
    currency: 'DOP',
    asOfDate: '2026-12-01',
    appBalance: '1000.00',
    realBalance: '800.00',
    difference: '-200.00',
    note: null,
    createdAt: '2026-12-01T12:00:00.000Z',
    adjustments: [
      {
        id: 'adjustment-1',
        kind: 'COMISION',
        amount: '-200.00',
        transactionId: 'tx-adjustment-1',
      },
    ],
    ...overrides,
  };
}

/** Un saldo desviado como lo devuelve la comprobación de integridad. */
export function fakeDrift(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: 'drift-1',
    accountId: ACCOUNT_ID,
    cardId: null,
    currency: 'DOP',
    name: 'Ahorro',
    storedBalance: '1000.00',
    expectedBalance: '1200.00',
    difference: '200.00',
    detectedAt: '2026-12-10T00:00:00.000Z',
    resolvedAt: null,
    ...overrides,
  };
}

/** Un import de correo en revisión como lo devuelve la cola. */
export function fakeImportReview(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: IMPORT_REVIEW_ID,
    signalId: 'signal-1',
    sourceEmailMessageId: 'message-1',
    reviewReason: 'TRANSACTION_DATE_SUGGESTED',
    candidate: {
      transaction: {
        kind: 'TRANSACTION',
        amount: 250.75,
        currency: 'DOP',
        transactionDate: '2026-11-01T18:30:00.000Z',
        direction: 'DEBIT',
        movementClass: 'PURCHASE',
      },
    },
    createdAt: '2026-11-02T10:00:00.000Z',
    updatedAt: '2026-11-02T10:00:00.000Z',
    ...overrides,
  };
}

/** Lo que un borrado de la cuenta Ahorro se llevaría, para la vista previa. */
export function fakeDeletionImpact(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    kind: 'account',
    id: ACCOUNT_ID,
    name: 'Ahorro',
    counts: {
      accounts: 0,
      cards: 2,
      loans: 0,
      transactions: 142,
      installments: 0,
    },
    samples: [
      { label: 'Súper', detail: 'DOP 450.00 · 2026-12-05' },
      { label: 'Farmacia', detail: 'DOP 120.00 · 2026-12-04' },
    ],
    ...overrides,
  };
}

/** Una importación de estado de cuenta analizada, lista para aplicar. */
export function fakeStatementImport(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: STATEMENT_IMPORT_ID,
    status: 'READY',
    error: null,
    failureReason: null,
    target: {
      kind: 'CARD',
      id: CARD_ID,
      name: 'Visa Oro',
      currency: 'DOP',
    },
    header: {
      currency: 'DOP',
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
      dueDate: '2026-12-15',
      previousBalance: '0.00',
      closingBalance: '1200.00',
      minimumPayment: '200.00',
    },
    period: { from: '2026-11-01', to: '2026-11-30' },
    counts: { lines: 2, matched: 1, missing: 1, extra: 0 },
    lines: [
      {
        id: STATEMENT_LINE_ID,
        date: '2026-11-05',
        description: 'Súper Nacional',
        amount: '450.00',
        currency: 'DOP',
        type: 'DEBIT',
        reference: null,
        decision: 'CREATE',
        categoryId: null,
        categoryName: null,
        transactionId: null,
      },
      {
        id: OTHER_STATEMENT_LINE_ID,
        date: '2026-11-06',
        description: 'Pago recibido',
        amount: '300.00',
        currency: 'DOP',
        type: 'CREDIT',
        reference: null,
        decision: 'MATCH',
        categoryId: null,
        categoryName: null,
        transactionId: TRANSACTION_ID,
      },
    ],
    extra: [],
    difference: '1200.00',
    adjustment: null,
    createdAt: '2026-12-01T12:00:00.000Z',
    appliedAt: null,
    ...overrides,
  };
}

/** Dobles de las lecturas y escrituras que usa la tanda 2 del agente. */
function createWriteFacadeMocks() {
  return {
    createAccount: jest.fn().mockResolvedValue(fakeAccount()),
    updateAccount: jest.fn().mockResolvedValue(fakeAccount()),
    createCard: jest.fn().mockResolvedValue(fakeCardDetail()),
    updateCard: jest.fn().mockResolvedValue(fakeCardDetail()),
    updateCardBalance: jest.fn().mockResolvedValue({
      id: 'balance-1',
      cardId: CARD_ID,
      currency: 'DOP',
      balance: '1500.00',
      creditLimit: '5000.00',
    }),
    updateCardCreditLimit: jest.fn().mockResolvedValue({
      id: 'balance-1',
      cardId: CARD_ID,
      currency: 'DOP',
      balance: '500.00',
      creditLimit: '6000.00',
    }),
    getInstitution: jest.fn().mockResolvedValue(fakeInstitution()),
    createInstitution: jest.fn().mockResolvedValue(fakeInstitution()),
    updateInstitution: jest.fn().mockResolvedValue(fakeInstitution()),
    updateCategory: jest.fn().mockResolvedValue({
      id: CATEGORY_ID,
      name: 'Comida',
      type: 'EXPENSE',
      parentId: null,
      icon: null,
      color: null,
      isSystem: false,
    }),
    updateMerchant: jest.fn().mockResolvedValue(fakeMerchant()),
    updateBudget: jest.fn().mockResolvedValue(fakeBudgetView()),
    createLoan: jest.fn().mockResolvedValue(fakeLoan()),
    updateLoan: jest.fn().mockResolvedValue(fakeLoan()),
    createReceivable: jest.fn().mockResolvedValue(fakeReceivable()),
    updateReceivable: jest.fn().mockResolvedValue(fakeReceivable()),
    createRecurring: jest
      .fn()
      .mockResolvedValue(fakeRecurringPattern({ id: PATTERN_UUID })),
    getRecurringPattern: jest
      .fn()
      .mockResolvedValue(fakeRecurringPattern({ id: PATTERN_UUID })),
    updateRecurring: jest
      .fn()
      .mockResolvedValue(fakeRecurringPattern({ id: PATTERN_UUID })),
    createSubscription: jest.fn().mockResolvedValue(fakeSubscription()),
    updateSubscription: jest.fn().mockResolvedValue(fakeSubscription()),
    getOperationLegs: jest.fn().mockResolvedValue(fakeTransferOperation()),
    updateTransfer: jest.fn().mockResolvedValue({ success: true }),
    updateCardPayment: jest.fn().mockResolvedValue({ success: true }),
  };
}

export function createFakeFacade() {
  return {
    getBaseCurrency: jest.fn().mockResolvedValue('DOP'),
    changeBaseCurrency: jest.fn().mockResolvedValue({
      baseCurrency: 'USD',
      previousBaseCurrency: 'DOP',
      rebasedTransactions: 3,
      rebasedBudgets: 1,
    }),
    getExchangeRates: jest.fn().mockResolvedValue({
      baseCurrency: 'DOP',
      date: '2026-12-09',
      rates: [
        { currency: 'USD', rate: '58.50' },
        { currency: 'EUR', rate: null },
      ],
    }),
    listInstitutions: jest.fn().mockResolvedValue({
      items: [
        {
          id: INSTITUTION_ID,
          name: 'Banco Uno',
          type: 'bank',
          shortName: 'BU',
          sortOrder: 0,
          domain: null,
          color: null,
          logoUrl: null,
          country: 'DO',
          isActive: true,
          isSystem: false,
        },
      ],
      nextCursor: null,
      hasMore: false,
    }),
    listSubscriptionPage: jest.fn().mockResolvedValue({
      items: [fakeSubscription()],
      nextCursor: null,
      hasMore: false,
    }),
    getSubscription: jest.fn().mockResolvedValue(fakeSubscription()),
    getSubscriptionsSummary: jest.fn().mockResolvedValue({
      baseCurrency: 'DOP',
      activeCount: 3,
      monthlyCost: '1500.00',
      annualCost: '18000.00',
      previousMonthlyCost: '1200.00',
      realSpendThisMonth: '1500.00',
      realSpendPreviousMonth: '1200.00',
      trend: { direction: 'up', percent: 25 },
      pendingDetectedCount: 1,
      cancelledAnnualSavings: '0.00',
      reminderWindowDays: 3,
      byCurrency: [
        {
          currency: 'DOP',
          monthlyCost: '1500.00',
          annualCost: '18000.00',
          activeCount: 3,
        },
      ],
      upcoming: [],
    }),
    getSubscriptionsBreakdown: jest.fn().mockResolvedValue({
      baseCurrency: 'DOP',
      by: 'category',
      items: [
        { key: 'streaming', label: 'Streaming', count: 2, amount: '900.00' },
      ],
    }),
    getUpcomingSubscriptions: jest.fn().mockResolvedValue({
      from: '2026-12-10',
      to: '2027-01-09',
      items: [
        {
          id: `${SUBSCRIPTION_ID}:2026-12-15`,
          subscriptionId: SUBSCRIPTION_ID,
          name: 'Netflix',
          logoUrl: null,
          amount: '900.00',
          currency: 'DOP',
          date: '2026-12-15',
          daysUntil: 5,
          paymentMethod: null,
        },
      ],
    }),
    getUpcomingRecurring: jest.fn().mockResolvedValue([fakeRecurringPattern()]),
    dismissAllSubscriptionAlerts: jest.fn().mockResolvedValue({ dismissed: 2 }),
    getSubscriptionAlerts: jest.fn().mockResolvedValue([
      {
        id: `UPCOMING_CHARGE:${SUBSCRIPTION_ID}:2026-12-15`,
        kind: 'UPCOMING_CHARGE',
        subscriptionId: SUBSCRIPTION_ID,
        subscriptionName: 'Netflix',
        date: '2026-12-15',
        currency: 'DOP',
        amount: '900.00',
        previousAmount: null,
        expectedAmount: null,
        percent: null,
        daysUntil: 5,
      },
    ]),
    pauseSubscription: jest
      .fn()
      .mockResolvedValue(fakeSubscription({ status: 'PAUSED' })),
    resumeSubscription: jest
      .fn()
      .mockResolvedValue(fakeSubscription({ status: 'ACTIVE' })),
    confirmSubscriptionPayment: jest.fn().mockResolvedValue({
      id: PAYMENT_ID,
      amount: '900.00',
      currency: 'DOP',
      paidAt: '2026-12-10T00:00:00.000Z',
      source: 'MANUAL',
    }),
    listRecurringPatterns: jest.fn().mockResolvedValue({
      items: [fakeRecurringPattern()],
      nextCursor: null,
      hasMore: false,
    }),
    listMerchantPage: jest.fn().mockResolvedValue({
      items: [fakeMerchant()],
      nextCursor: null,
      hasMore: false,
    }),
    getMerchant: jest.fn().mockResolvedValue(fakeMerchant()),
    createMerchant: jest
      .fn()
      .mockResolvedValue(fakeMerchant({ id: OTHER_MERCHANT_ID, name: 'Uber' })),
    deleteMerchant: jest.fn().mockResolvedValue({ success: true }),
    deleteCardBalance: jest.fn().mockResolvedValue({ success: true }),
    dismissMerchantDuplicate: jest.fn().mockResolvedValue({ dismissed: true }),
    undoDismissMerchantDuplicate: jest
      .fn()
      .mockResolvedValue({ dismissed: false }),
    dismissedMerchantPairs: jest.fn().mockResolvedValue(new Map()),
    getSpendingOverTime: jest.fn().mockResolvedValue({
      points: [
        { date: '2026-11-01', expenses: '1200.00', income: '0.00' },
        { date: '2026-12-01', expenses: '1500.00', income: '9000.00' },
      ],
    }),
    getWeeklySummary: jest.fn().mockResolvedValue({
      weekStart: '2026-12-07',
      weekEnd: '2026-12-13',
      currency: 'DOP',
      expenses: '2500.00',
      averageExpenses: '2100.00',
      topCategories: [
        { name: 'Súper', icon: null, color: null, total: '1500.00' },
      ],
      budgetsAtRisk: [
        {
          id: 'budget-1',
          name: 'Súper',
          pctUsed: 95,
          spent: '7600.00',
          limit: '8000.00',
        },
      ],
      upcomingInstallments: [
        {
          loanId: LOAN_ID,
          lenderName: 'Banco Uno',
          amount: '8500.00',
          currency: 'DOP',
          dueDate: '2026-12-15',
        },
      ],
      cardDueDates: [
        { cardId: CARD_ID, name: 'Visa Oro', lastFour: '4242', dueDay: 20 },
      ],
      pendingEmails: 2,
    }),
    getBalanceSheet: jest.fn().mockResolvedValue(fakeBalanceSheet()),
    getBankCharges: jest.fn().mockResolvedValue({
      from: '2026-12-01',
      to: '2026-12-31',
      total: '-50.00',
      count: 2,
      byMonth: [{ month: '2026-12', total: '-50.00', count: 2 }],
      byInstitution: [{ name: 'Popular', total: '-50.00', count: 2 }],
      byKind: [{ kind: 'COMISION', total: '-50.00', count: 2 }],
    }),
    listCardStatementPage: jest.fn().mockResolvedValue({
      items: [fakeCardStatement()],
      nextCursor: null,
      hasMore: false,
    }),
    getCardStatement: jest.fn().mockResolvedValue({
      statement: fakeCardStatement(),
      movements: [fakeStatementMovement()],
      payments: [fakeStatementMovement({ type: 'CARD_PAYMENT' })],
    }),
    listAccounts: jest.fn().mockResolvedValue([
      {
        id: ACCOUNT_ID,
        name: 'Ahorro',
        institutionName: 'Banco Uno',
        type: 'SAVINGS',
        currency: 'DOP',
        balance: '1000.00',
        freeBalance: '1000.00',
        isActive: true,
      },
    ]),
    getAccount: jest.fn().mockResolvedValue({
      id: ACCOUNT_ID,
      institutionId: 'institution-1',
      institutionName: 'Banco Uno',
      institutionLogoUrl: null,
      institutionColor: null,
      name: 'Ahorro',
      type: 'SAVINGS',
      currency: 'DOP',
      accountNumberLast4: '1234',
      isDefaultForInstitution: true,
      balance: '1000.00',
      earmarkedAmount: '100.00',
      freeBalance: '900.00',
      color: null,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }),
    getAccountHistory: jest.fn().mockResolvedValue({
      items: [
        {
          id: 'event-1',
          kind: 'ADJUSTMENT',
          at: '2026-12-05T14:30:00.000Z',
          amount: '100.00',
          currency: 'DOP',
          payload: { transactionId: TRANSACTION_ID },
        },
      ],
      nextCursor: null,
      hasMore: false,
    }),
    listCards: jest.fn().mockResolvedValue([
      {
        id: CARD_ID,
        name: 'Visa Oro',
        institutionName: 'Banco Uno',
        type: 'CREDIT',
        network: 'VISA',
        lastFour: '4242',
        isActive: true,
        balances: [
          {
            currency: 'DOP',
            balance: '500.00',
            creditLimit: '5000.00',
            availableCredit: '4500.00',
          },
        ],
      },
    ]),
    getCard: jest.fn().mockResolvedValue({
      id: CARD_ID,
      institutionId: 'institution-1',
      institutionName: 'Banco Uno',
      institutionLogoUrl: null,
      institutionColor: null,
      networkLogoUrl: null,
      accountId: ACCOUNT_ID,
      accountName: 'Ahorro',
      name: 'Visa Oro',
      type: 'CREDIT',
      network: 'VISA',
      lastFour: '4242',
      statementClosingDay: 15,
      paymentDueDay: 5,
      nextStatementDate: '2026-12-15',
      nextPaymentDueDate: '2027-01-05',
      color: null,
      isActive: true,
      balances: [
        {
          id: 'balance-1',
          currency: 'DOP',
          balance: '500.00',
          creditLimit: '5000.00',
          availableCredit: '4500.00',
        },
      ],
    }),
    getCardHistory: jest.fn().mockResolvedValue({
      items: [
        {
          id: 'event-2',
          kind: 'CREDIT_LIMIT',
          at: '2026-12-06T10:00:00.000Z',
          amount: null,
          currency: null,
          payload: { creditLimit: '5000.00' },
        },
      ],
      nextCursor: null,
      hasMore: false,
    }),
    listCurrencies: jest.fn().mockResolvedValue(['DOP', 'EUR', 'USD']),
    getBudgetTransactions: jest.fn().mockResolvedValue({
      items: [fakeTransaction()],
      nextCursor: null,
      hasMore: false,
    }),
    parseQuickEntry: jest.fn().mockResolvedValue({
      draft: {
        type: 'DEBIT',
        amount: '500.00',
        currency: 'DOP',
        categoryId: CATEGORY_ID,
        accountId: ACCOUNT_ID,
        cardId: null,
        date: '2026-12-15',
        merchant: 'Súper',
        description: null,
      },
      confidence: 0.9,
      missing: [],
    }),
    suggestMerchant: jest.fn().mockResolvedValue({
      merchantId: MERCHANT_ID,
      name: 'Súper Nacional',
      categoryId: CATEGORY_ID,
      categorySource: 'MANUAL',
    }),
    listMerchantDuplicates: jest.fn().mockResolvedValue([
      {
        id: OTHER_MERCHANT_ID,
        name: 'Súper Nacional SA',
        logoUrl: null,
        monthSpend: '300.00',
        monthMovements: 2,
        reason: 'TRAILING_NUMBER',
      },
    ]),
    listLoanInstallmentsPage: jest.fn().mockResolvedValue({
      items: [fakeInstallment()],
      nextCursor: null,
      hasMore: false,
    }),
    listSavingsGoalContributions: jest.fn().mockResolvedValue({
      items: [fakeAllocation()],
      nextCursor: null,
      hasMore: false,
    }),
    listSubscriptionPayments: jest.fn().mockResolvedValue({
      items: [
        {
          id: PAYMENT_ID,
          amount: '900.00',
          currency: 'DOP',
          paidAt: '2026-12-15T12:00:00.000Z',
          source: 'MANUAL',
          transactionId: TRANSACTION_ID,
          transaction: {
            id: TRANSACTION_ID,
            merchant: 'Netflix',
            amount: '900.00',
            currency: 'DOP',
            transactionDate: '2026-12-15T12:00:00.000Z',
            accountName: 'Ahorro',
            cardName: null,
          },
        },
      ],
      nextCursor: null,
      hasMore: false,
    }),
    listCategories: jest.fn().mockResolvedValue([
      {
        id: CATEGORY_ID,
        name: 'Súper',
        type: 'EXPENSE',
        parentId: null,
        isSystem: false,
      },
    ]),
    listTransactions: jest.fn().mockResolvedValue({
      items: [fakeTransaction()],
      nextCursor: null,
      hasMore: false,
    }),
    getTransaction: jest.fn().mockResolvedValue(fakeTransaction()),
    getSpendingByCategory: jest.fn().mockResolvedValue([
      { categoryId: CATEGORY_ID, name: 'Súper', total: '400.00' },
      { categoryId: null, name: 'Sin categoría', total: '100.00' },
    ]),
    createTransaction: jest.fn().mockResolvedValue(fakeTransaction()),
    updateTransaction: jest
      .fn()
      .mockResolvedValue(fakeTransaction({ categoryId: 'category-2' })),
    confirmTransaction: jest
      .fn()
      .mockResolvedValue(fakeTransaction({ status: 'CONFIRMED' })),
    unconfirmTransaction: jest
      .fn()
      .mockResolvedValue(fakeTransaction({ status: 'PENDING' })),
    markTransactionNotDuplicate: jest.fn().mockResolvedValue({ success: true }),
    confirmTransfer: jest.fn().mockResolvedValue(undefined),
    unconfirmTransfer: jest.fn().mockResolvedValue(undefined),
    deleteTransaction: jest
      .fn()
      .mockResolvedValue({ success: true, undoId: 'group-1' }),
    reverseTransaction: jest
      .fn()
      .mockResolvedValue(fakeTransaction({ status: 'REVERSED' })),
    reverseTransfer: jest.fn().mockResolvedValue(undefined),
    createTransferTransaction: jest.fn().mockResolvedValue({
      transferGroupId: 'group-1',
      debit: fakeTransaction({ id: 'tx-debit', type: 'DEBIT' }),
      credit: fakeTransaction({
        id: 'tx-credit',
        type: 'CREDIT',
        accountId: OTHER_ACCOUNT_ID,
        accountName: 'Corriente',
      }),
    }),
    createCardPayment: jest.fn().mockResolvedValue({
      transferGroupId: 'group-2',
      debit: fakeTransaction({ id: 'tx-payment', type: 'DEBIT' }),
      credit: fakeTransaction({
        id: 'tx-card-credit',
        type: 'CREDIT',
        cardId: CARD_ID,
        cardName: 'Visa Oro',
      }),
    }),
    adjustBalance: jest.fn().mockResolvedValue({
      adjusted: true,
      balance: '1200.00',
      transaction: { id: 'tx-adjustment' },
    }),
    createCategory: jest.fn().mockResolvedValue({
      id: 'category-new',
      name: 'Mascotas',
      type: 'EXPENSE',
      parentId: null,
      isSystem: false,
    }),
    deleteCategory: jest.fn().mockResolvedValue({ success: true }),
    createBudget: jest.fn().mockResolvedValue({
      id: 'budget-1',
      amountLimit: '8000.00',
      amountSpent: '0.00',
      periodStart: new Date('2026-12-01T00:00:00.000Z'),
      periodEnd: new Date('2026-12-31T00:00:00.000Z'),
      category: { name: 'Súper' },
    }),
    deleteBudget: jest.fn().mockResolvedValue({ success: true }),
    getBudget: jest
      .fn()
      .mockResolvedValue(
        fakeBudgetView({ id: 'budget-1', amountSpent: '0.00' }),
      ),
    listBudgets: jest.fn().mockResolvedValue([]),
    ...createWriteFacadeMocks(),
    listSavingsGoals: jest.fn().mockResolvedValue([fakeSavingsGoal()]),
    getSavingsGoal: jest.fn().mockResolvedValue(fakeSavingsGoal()),
    createSavingsGoal: jest.fn().mockResolvedValue(fakeSavingsGoal()),
    updateSavingsGoal: jest.fn().mockResolvedValue(fakeSavingsGoal()),
    deleteSavingsGoal: jest.fn().mockResolvedValue({ success: true }),
    getSavingsGoalContribution: jest.fn().mockResolvedValue(fakeAllocation()),
    removeSavingsGoalContribution: jest
      .fn()
      .mockResolvedValue({ success: true }),
    recordSavingsGoalContribution: jest
      .fn()
      .mockResolvedValue(fakeAllocation()),
    listLoans: jest.fn().mockResolvedValue([fakeLoan()]),
    getLoan: jest.fn().mockResolvedValue(fakeLoan()),
    getLoanSchedule: jest.fn().mockResolvedValue([fakeInstallment()]),
    previewLoanPrepayment: jest.fn().mockResolvedValue({
      newBalance: 70000,
      totalInstallments: 10,
      installmentAmount: 8200,
      interestRemaining: 12000,
      newEndDate: new Date('2027-10-05T00:00:00.000Z'),
    }),
    payNextLoanInstallment: jest.fn().mockResolvedValue({
      installmentNo: 6,
      breakdown: {
        lateFee: 0,
        fees: 0,
        insurance: 0,
        interest: 1500,
        principal: 7000,
        applied: 8500,
      },
      paidAmount: 8500,
      status: 'PAID',
      currentBalance: 66500,
    }),
    prepayLoan: jest.fn().mockResolvedValue({
      prepayment: {
        id: 'prepayment-1',
        loanId: LOAN_ID,
        amount: '5000.00',
        penalty: '0.00',
        mode: 'REDUCE_TERM',
        paidAt: new Date('2026-12-09T14:00:00.000Z'),
        transactionId: 'tx-prepayment',
        createdAt: '2026-12-09T14:00:00.000Z',
      },
      loan: fakeLoan({
        currentBalance: '70000.00',
        totalInstallments: 10,
        installmentAmount: '8200.00',
      }),
      schedulePreview: [
        fakeInstallment({
          installmentNo: 10,
          dueDate: new Date('2027-10-05T00:00:00.000Z'),
        }),
      ],
    }),
    listReceivables: jest.fn().mockResolvedValue([fakeReceivable()]),
    getReceivable: jest.fn().mockResolvedValue(fakeReceivable()),
    listReceivablePayments: jest.fn().mockResolvedValue({
      items: [fakeReceivablePayment()],
      nextCursor: null,
      hasMore: false,
    }),
    recordReceivablePayment: jest
      .fn()
      .mockResolvedValue(fakeReceivablePayment()),
    applyReceivableCredit: jest.fn().mockResolvedValue({ success: true }),
    linkTransaction: jest.fn().mockResolvedValue({
      kind: 'LOAN_INSTALLMENT',
      targetId: INSTALLMENT_ID,
      label: 'Cuota 6: Banco Uno',
    }),
    unlinkTransaction: jest.fn().mockResolvedValue({ success: true }),
    getRecycleBin: jest.fn().mockResolvedValue({
      archived: [],
      items: [
        {
          type: 'account',
          id: ACCOUNT_ID,
          label: 'Ahorro',
          logoUrl: null,
          deletedAt: '2026-12-08T12:00:00.000Z',
          sizeBytes: 2048,
        },
      ],
      nextCursor: null,
      hasMore: false,
    }),
    pendingDeletions: jest.fn().mockResolvedValue(
      new Map([
        [
          `account:${ACCOUNT_ID}`,
          {
            type: 'account',
            id: ACCOUNT_ID,
            deletedAt: '2026-12-08T12:00:00.000Z',
            sizeBytes: 2048,
          },
        ],
      ]),
    ),
    describeDeletion: jest.fn().mockResolvedValue(fakeDeletionImpact()),
    deleteEntity: jest.fn().mockResolvedValue({ success: true }),
    restoreEntity: jest.fn().mockResolvedValue({ success: true }),
    mergeTransaction: jest.fn().mockResolvedValue({ success: true }),
    previewReconciliation: jest.fn().mockResolvedValue({
      accountId: ACCOUNT_ID,
      cardId: null,
      currency: 'DOP',
      name: 'Ahorro',
      appBalance: '1000.00',
      realBalance: '1200.00',
      difference: '-200.00',
      suggestedAdjustments: [{ kind: 'COMISION', amount: '-200.00' }],
    }),
    createReconciliation: jest.fn().mockResolvedValue({
      id: 'reconciliation-1',
      currency: 'DOP',
      difference: '-200.00',
      adjustments: [],
    }),
    mergeMerchants: jest.fn().mockResolvedValue(fakeMerchant()),
    merchantMergeImpact: jest.fn().mockResolvedValue({
      sourceId: MERCHANT_ID,
      sourceName: 'Super Nacional',
      targetId: OTHER_MERCHANT_ID,
      targetName: 'Super Nacional SA',
      movements: 12,
    }),
    cancelSubscription: jest
      .fn()
      .mockResolvedValue(fakeSubscription({ status: 'CANCELLED' })),
    writeOffReceivable: jest.fn().mockResolvedValue(undefined),
    getStatementImport: jest.fn().mockResolvedValue(fakeStatementImport()),
    applyStatementImport: jest
      .fn()
      .mockResolvedValue(fakeStatementImport({ status: 'APPLIED' })),
    updateStatementImportLine: jest.fn().mockResolvedValue(
      fakeStatementImport({
        lines: [
          {
            ...(fakeStatementImport().lines as Record<string, unknown>[])[0],
            decision: 'MATCH',
            transactionId: TRANSACTION_ID,
          },
          ...(fakeStatementImport().lines as Record<string, unknown>[]).slice(
            1,
          ),
        ],
      }),
    ),
    discardStatementImport: jest.fn().mockResolvedValue(undefined),
    updateCardStatement: jest.fn().mockResolvedValue(undefined),
    listImportReview: jest.fn().mockResolvedValue([fakeImportReview()]),
    getImportReview: jest.fn().mockResolvedValue(fakeImportReview()),
    resolveImportReview: jest.fn().mockResolvedValue({
      id: IMPORT_REVIEW_ID,
      status: 'IMPORTED',
      outcome: 'IMPORTED',
      transactionId: TRANSACTION_ID,
      reviewReason: null,
    }),
    listReconciliations: jest.fn().mockResolvedValue({
      items: [fakeReconciliation()],
      nextCursor: null,
      hasMore: false,
    }),
    getReconciliationStatus: jest.fn().mockResolvedValue({
      month: '2026-12',
      items: [],
      reconciledCount: 0,
      pendingCount: 0,
    }),
    getReconciliation: jest.fn().mockResolvedValue(fakeReconciliation()),
    deleteReconciliation: jest
      .fn()
      .mockResolvedValue({ success: true, undoId: RECONCILIATION_ID }),
    checkIntegrity: jest.fn().mockResolvedValue({ drifts: [fakeDrift()] }),
    recalculateIntegrity: jest.fn().mockResolvedValue({
      corrected: true,
      accountId: ACCOUNT_ID,
      cardId: null,
      currency: 'DOP',
      balance: '1200.00',
    }),
    searchBrands: jest
      .fn()
      .mockResolvedValue([{ name: 'Netflix', domain: 'netflix.com' }]),
    lookupInstitution: jest.fn().mockResolvedValue({
      id: INSTITUTION_UUID,
      name: 'Banco Uno',
      type: 'bank',
      shortName: 'BU',
      sortOrder: 0,
      domain: null,
      color: null,
      logoUrl: null,
      country: 'DO',
      isActive: true,
      isSystem: false,
    }),
    updateInstitution: jest.fn().mockResolvedValue({
      id: INSTITUTION_UUID,
      name: 'Banco Uno',
      type: 'bank',
      shortName: 'BU',
      sortOrder: 0,
      domain: 'bhd.com.do',
      color: null,
      logoUrl: 'https://cdn.example/bhd.png',
      country: 'DO',
      isActive: true,
      isSystem: false,
    }),
    updateMerchant: jest
      .fn()
      .mockResolvedValue(fakeMerchant({ domain: 'netflix.com' })),
    deleteMerchantLogo: jest
      .fn()
      .mockResolvedValue(fakeMerchant({ domain: null, logoUrl: null })),
    updateSubscription: jest
      .fn()
      .mockResolvedValue(fakeSubscription({ domain: 'netflix.com' })),
  };
}

export type FakeFacade = ReturnType<typeof createFakeFacade>;

/** La fachada doble como la reciben las capacidades. */
export function asFacade(fake: FakeFacade): FinanceFacade {
  return fake as unknown as FinanceFacade;
}
