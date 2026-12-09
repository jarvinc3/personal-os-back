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
export const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';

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

/**
 * Fachada doble para las pruebas de capacidades de Finanzas: cada método es un
 * espía y los datos por defecto son una cuenta, una tarjeta y una categoría.
 */
export function createFakeFacade() {
  return {
    getBaseCurrency: jest.fn().mockResolvedValue('DOP'),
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
    getBudget: jest.fn().mockResolvedValue({
      id: 'budget-1',
      amountLimit: '8000.00',
      amountSpent: '0.00',
      periodStart: new Date('2026-12-01T00:00:00.000Z'),
      periodEnd: new Date('2026-12-31T00:00:00.000Z'),
      category: { name: 'Súper' },
    }),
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
    linkTransaction: jest.fn().mockResolvedValue({
      kind: 'LOAN_INSTALLMENT',
      targetId: INSTALLMENT_ID,
      label: 'Cuota 6: Banco Uno',
    }),
    unlinkTransaction: jest.fn().mockResolvedValue({ success: true }),
  };
}

export type FakeFacade = ReturnType<typeof createFakeFacade>;

/** La fachada doble como la reciben las capacidades. */
export function asFacade(fake: FakeFacade): FinanceFacade {
  return fake as unknown as FinanceFacade;
}
