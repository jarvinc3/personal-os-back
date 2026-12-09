import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import { asFacade, createFakeFacade } from './finance-ai-spec-helpers';

const CONTEXT: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

function createProvider() {
  const facade = createFakeFacade();
  const provider = new FinanceAiCapabilities(
    { getAnalyticsSummary: jest.fn() } as never,
    {
      userModule: { findFirst: jest.fn().mockResolvedValue({ id: 'um-1' }) },
      user: {
        findUnique: jest.fn().mockResolvedValue({ timezone: 'UTC' }),
      },
    } as never,
    { lookup: jest.fn() } as never,
    asFacade(facade),
  );
  return { provider, facade };
}

function series(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    date: `2026-06-${String((index % 28) + 1).padStart(2, '0')}`,
    expenses: `${100 + index}.00`,
    income: '0.00',
  }));
}

describe('lecturas de analítica de Finanzas para el agente', () => {
  it('manda los 60 puntos más recientes e informa cuántos eran', async () => {
    const { provider, facade } = createProvider();
    const all = series(75);
    facade.getSpendingOverTime.mockResolvedValueOnce({ points: all });

    const output = (await provider.execute(
      CONTEXT,
      'finance_spending_over_time',
      { groupBy: 'day' },
    )) as Record<string, unknown>;
    const points = output.points as Array<Record<string, unknown>>;

    expect(points).toHaveLength(60);
    expect(output.totalPoints).toBe(75);
    expect(output.hasMore).toBe(true);
    // Se recorta el principio: quedan los puntos con las fechas más nuevas.
    expect(points[0]).toEqual({
      date: all[15]?.date,
      expenses: all[15]?.expenses,
      income: all[15]?.income,
    });
    expect(points[59]).toEqual({
      date: all[74]?.date,
      expenses: all[74]?.expenses,
      income: all[74]?.income,
    });
  });

  it('sin rango usa los últimos seis meses en la zona del usuario', async () => {
    const { provider, facade } = createProvider();
    facade.getSpendingOverTime.mockResolvedValueOnce({ points: [] });

    const output = (await provider.execute(
      CONTEXT,
      'finance_spending_over_time',
      {},
    )) as Record<string, unknown>;

    const args = facade.getSpendingOverTime.mock.calls[0];
    expect(args[0]).toBe('user-1');
    expect(args[1]).toMatch(/T00:00:00\.000Z$/);
    expect(args[2]).toMatch(/T23:59:59\.999Z$/);
    expect(args[3]).toBe('month');
    expect(output.groupBy).toBe('month');
  });

  it('manda el resumen semanal con sus listas acotadas a cinco', async () => {
    const { provider, facade } = createProvider();
    facade.getWeeklySummary.mockResolvedValueOnce({
      weekStart: '2026-12-07',
      weekEnd: '2026-12-13',
      currency: 'DOP',
      expenses: '2500.00',
      averageExpenses: '2100.00',
      topCategories: Array.from({ length: 8 }, (_, index) => ({
        name: `Categoría ${index}`,
        icon: null,
        color: null,
        total: '100.00',
      })),
      budgetsAtRisk: Array.from({ length: 7 }, (_, index) => ({
        id: `budget-${index}`,
        name: 'Súper',
        pctUsed: 95,
        spent: '100.00',
        limit: '120.00',
      })),
      upcomingInstallments: Array.from({ length: 6 }, (_, index) => ({
        loanId: `loan-${index}`,
        lenderName: 'Banco Uno',
        amount: '8500.00',
        currency: 'DOP',
        dueDate: '2026-12-15',
      })),
      cardDueDates: Array.from({ length: 6 }, (_, index) => ({
        cardId: `card-${index}`,
        name: 'Visa Oro',
        lastFour: '4242',
        dueDay: 20,
      })),
      pendingEmails: 2,
    });

    const output = (await provider.execute(
      CONTEXT,
      'finance_weekly_summary',
      {},
    )) as Record<string, Record<string, unknown>[]>;

    expect(facade.getWeeklySummary).toHaveBeenCalledWith('user-1', undefined);
    expect(output.topCategories).toHaveLength(5);
    expect(output.budgetsAtRisk).toHaveLength(5);
    expect(output.upcomingInstallments).toHaveLength(5);
    expect(output.cardDueDates).toHaveLength(5);
  });

  it('agrupa los cargos del banco por el criterio pedido', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_bank_charge_list',
      { month: '2026-11', groupBy: 'institution' },
    )) as Record<string, unknown>;

    const range = facade.getBankCharges.mock.calls[0]?.[1];
    expect(range?.groupBy).toBe('institution');
    expect(range?.from.toISOString()).toBe('2026-11-01T00:00:00.000Z');
    expect(range?.to.toISOString()).toBe('2026-11-30T23:59:59.999Z');
    expect(output).toMatchObject({
      groupBy: 'institution',
      total: '-50.00',
      count: 2,
      groups: [{ key: 'Popular', total: '-50.00', count: 2 }],
    });
  });
});
