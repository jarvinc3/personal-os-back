import type { FinanceFacade } from '../finance.facade';

/** Ids de las filas dobles, con forma de UUID como los del API. */
export const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
export const OTHER_ACCOUNT_ID = '22222222-2222-4222-8222-222222222222';
export const CARD_ID = '33333333-3333-4333-8333-333333333333';
export const CATEGORY_ID = '44444444-4444-4444-8444-444444444444';
export const TRANSACTION_ID = '55555555-5555-4555-8555-555555555555';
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
  };
}

export type FakeFacade = ReturnType<typeof createFakeFacade>;

/** La fachada doble como la reciben las capacidades. */
export function asFacade(fake: FakeFacade): FinanceFacade {
  return fake as unknown as FinanceFacade;
}
