import type { NotificationIntentSink } from '@personal-os/contracts';
import type { ResolveUserBaseCurrencyUseCase } from '../fx/application/resolve-user-base-currency';
import { FinanceUnusualExpenseListener } from './finance-unusual-expense.listener';
import type { PrismaUnusualExpenseRepository } from './prisma-unusual-expense.repository';

const OCCURRED_AT = '2026-12-09T00:00:00.000Z';

const EXPENSE = {
  transactionId: 'tx-1',
  categoryId: 'cat-1',
  categoryName: 'Comida',
  amountBaseCurrency: 4200,
  transactionDate: new Date('2026-12-09T00:00:00.000Z'),
};

/** Cinco gastos previos: mediana 1000 y percentil 90 en 1200. */
const HISTORY = [1000, 1000, 1200, 1000, 1100];

function emitted(overrides: Record<string, unknown> = {}) {
  return {
    eventId: 'evt-1',
    userId: 'user-1',
    aggregateType: 'FinTransaction',
    aggregateId: 'tx-1',
    occurredAt: OCCURRED_AT,
    transactionId: 'tx-1',
    amount: 4200,
    currency: 'DOP',
    status: 'CONFIRMED',
    type: 'DEBIT',
    categoryName: 'Comida',
    ...overrides,
  };
}

describe('FinanceUnusualExpenseListener', () => {
  const submit = jest.fn().mockResolvedValue({
    accepted: true,
    notificationIds: ['n-1'],
  });
  const sink = { submit } as unknown as NotificationIntentSink;
  const findExpense = jest.fn();
  const previousAmounts = jest.fn();
  const expenses = {
    findExpense,
    previousAmounts,
  } as unknown as PrismaUnusualExpenseRepository;
  const execute = jest.fn().mockResolvedValue('DOP');
  const baseCurrency = { execute } as unknown as ResolveUserBaseCurrencyUseCase;
  const listener = new FinanceUnusualExpenseListener(
    expenses,
    baseCurrency,
    sink,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    submit.mockResolvedValue({ accepted: true, notificationIds: ['n-1'] });
    execute.mockResolvedValue('DOP');
    findExpense.mockResolvedValue(EXPENSE);
    previousAmounts.mockResolvedValue(HISTORY);
  });

  it('avisa del gasto que supera su categoría con el monto y las veces', async () => {
    await listener.onTransactionConfirmed(emitted());

    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0][0]).toMatchObject({
      sourceDomain: 'finance',
      type: 'transaction.unusual',
      title: 'Gasto inusual en Comida',
      body: 'DOP $4,200.00 es 4,2 veces lo habitual en Comida en los últimos 6 meses.',
      preferenceKey: 'unusualExpense',
      deduplicationKey: 'finance:transaction.unusual:tx-1',
      occurredAt: OCCURRED_AT,
      data: {
        moduleSlug: 'finance',
        notificationKey: 'unusualExpense',
        transactionId: 'tx-1',
        amount: 4200,
        currency: 'DOP',
        categoryId: 'cat-1',
        categoryName: 'Comida',
        timesMedian: 4.2,
      },
      cause: {
        eventId: 'evt-1',
        eventName: 'finance.transaction.confirmed',
      },
    });
    expect(previousAmounts).toHaveBeenCalledWith({
      userId: 'user-1',
      categoryId: 'cat-1',
      transactionId: 'tx-1',
      transactionDate: EXPENSE.transactionDate,
    });
  });

  it('no avisa cuando la categoría no tiene historial suficiente', async () => {
    previousAmounts.mockResolvedValue([1000, 1000, 1000, 1000]);

    await listener.onTransactionConfirmed(emitted());

    expect(submit).not.toHaveBeenCalled();
  });

  it('no avisa cuando el gasto no supera el percentil 90 de su categoría', async () => {
    previousAmounts.mockResolvedValue([1000, 1000, 1000, 1000, 10_000]);

    await listener.onTransactionConfirmed(emitted());

    expect(submit).not.toHaveBeenCalled();
  });

  it('no avisa de un movimiento que no es un gasto con categoría', async () => {
    findExpense.mockResolvedValue(null);

    await listener.onTransactionConfirmed(emitted({ type: 'CREDIT' }));

    expect(previousAmounts).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it('no avisa de un movimiento que solo es efecto de una acción ya vista', async () => {
    await listener.onTransactionConfirmed(emitted({ announce: false }));

    expect(findExpense).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it('no avisa cuando el evento no trae usuario', async () => {
    await listener.onTransactionConfirmed(emitted({ userId: undefined }));

    expect(findExpense).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });
});
