import { AiCapabilityError } from '@personal-os/contracts';
import { BudgetViewSuggestionPlanner } from './budget-view-suggestion.planner';

function setup() {
  const capabilities = {
    execute: jest.fn().mockResolvedValue({
      month: '2026-12',
      baseCurrency: 'DOP',
      budgets: [
        {
          budgetId: 'budget-1',
          categoryName: 'Alimentación',
          currency: 'DOP',
          spentAmount: '7605.00',
          limitAmount: '6500.00',
          effectiveLimit: '6500.00',
          percentUsed: 117,
          isOverLimit: true,
          alertThresholdPct: 80,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
        },
      ],
    }),
  };
  const planner = new BudgetViewSuggestionPlanner(capabilities as never);
  return { planner, capabilities };
}

describe('BudgetViewSuggestionPlanner', () => {
  it('arma las sugerencias con el resultado de la capacidad del agente', async () => {
    const { planner, capabilities } = setup();

    const suggestions = await planner.plan('user-1');

    expect(suggestions).toEqual([
      expect.objectContaining({
        suggestionKey: 'budget_usage:budget-1',
        label: 'Alimentación 117%',
      }),
      expect.objectContaining({
        suggestionKey: 'budget_limit:budget-1',
        action: {
          actionType: 'finance_budget_update_limit',
          arguments: {
            budgetId: 'budget-1',
            categoryName: 'Alimentación',
            currency: 'DOP',
            spentAmount: '7605.00',
            currentLimit: '6500.00',
            proposedLimit: '9507.00',
            periodStart: '2026-12-01',
            periodEnd: '2026-12-31',
            reason: 'Con 9507.00 quedarías en un 80% y saldrías de la alerta.',
          },
        },
      }),
    ]);
    expect(suggestions[0]).not.toHaveProperty('action');
    expect(capabilities.execute).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1' }),
      'finance_budget_overview',
      {},
    );
  });

  it('deja la vista sin sugerencias cuando Finance no está disponible', async () => {
    const { planner, capabilities } = setup();
    capabilities.execute.mockRejectedValue(
      new AiCapabilityError('CAPABILITY_UNAVAILABLE', 'módulo apagado'),
    );

    await expect(planner.plan('user-1')).resolves.toEqual([]);
  });

  it('propaga un fallo que no es una ausencia, para no esconderlo', async () => {
    const { planner, capabilities } = setup();
    capabilities.execute.mockRejectedValue(
      new AiCapabilityError('CAPABILITY_EXECUTION_FAILED', 'la base falló'),
    );

    await expect(planner.plan('user-1')).rejects.toMatchObject({
      code: 'CAPABILITY_EXECUTION_FAILED',
    });
  });

  it('propaga una salida con forma inesperada', async () => {
    const { planner, capabilities } = setup();
    capabilities.execute.mockResolvedValue({ budgets: [{ budgetId: 'x' }] });

    await expect(planner.plan('user-1')).rejects.toThrow(
      'finance_budget_overview devolvió una forma inesperada',
    );
  });
});
