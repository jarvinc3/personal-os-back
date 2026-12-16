import {
  formatPercentLabel,
  parseBudgetUsage,
  planBudgetSuggestions,
  proposedBudgetLimit,
  type BudgetUsageSnapshot,
} from './budget-view-suggestions';

function budget(
  overrides: Partial<BudgetUsageSnapshot> = {},
): BudgetUsageSnapshot {
  return {
    budgetId: 'budget-1',
    categoryName: 'Alimentación',
    currency: 'DOP',
    spentAmount: '7605.00',
    limitAmount: '6500.00',
    effectiveLimit: '6500.00',
    percentUsed: 117,
    alertThresholdPct: 80,
    isOverLimit: true,
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    ...overrides,
  };
}

describe('parseBudgetUsage', () => {
  it('lee los presupuestos del resultado de la capacidad', () => {
    expect(
      parseBudgetUsage({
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
    ).toEqual([
      {
        budgetId: 'budget-1',
        categoryName: 'Alimentación',
        currency: 'DOP',
        spentAmount: '7605.00',
        limitAmount: '6500.00',
        effectiveLimit: '6500.00',
        percentUsed: 117,
        alertThresholdPct: 80,
        isOverLimit: true,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      },
    ]);
  });

  it('rechaza una fila incompleta en vez de mostrar la vista vacía', () => {
    expect(() => parseBudgetUsage({ budgets: [{ budgetId: 'x' }] })).toThrow(
      'finance_budget_overview devolvió una forma inesperada',
    );
  });

  it('rechaza un resultado sin la lista o sin el umbral de alerta', () => {
    expect(() => parseBudgetUsage({})).toThrow(
      'finance_budget_overview devolvió una forma inesperada',
    );
    expect(() => parseBudgetUsage(null)).toThrow(
      'finance_budget_overview devolvió una forma inesperada',
    );
    expect(() =>
      parseBudgetUsage({
        budgets: [
          {
            budgetId: 'budget-1',
            categoryName: 'Transporte',
            currency: 'DOP',
            spentAmount: '2120.00',
            limitAmount: '4000.00',
            effectiveLimit: '4000.00',
            percentUsed: 53,
            isOverLimit: false,
            periodStart: '2026-12-01',
            periodEnd: '2026-12-31',
          },
        ],
      }),
    ).toThrow('finance_budget_overview devolvió una forma inesperada');
  });

  it('ignora los campos que la capacidad agregue en el futuro', () => {
    expect(
      parseBudgetUsage({
        budgets: [
          {
            budgetId: 'budget-1',
            categoryName: 'Transporte',
            currency: 'DOP',
            spentAmount: '2120.00',
            limitAmount: '4000.00',
            effectiveLimit: '4000.00',
            percentUsed: 53,
            alertThresholdPct: 80,
            isOverLimit: false,
            periodStart: '2026-12-01',
            periodEnd: '2026-12-31',
            campoNuevo: 'x',
          },
        ],
      }),
    ).toHaveLength(1);
  });
});

describe('planBudgetSuggestions', () => {
  it('propone el uso y el tope de la categoría con más sobregasto', () => {
    const planned = planBudgetSuggestions([budget()]);

    expect(planned.map((item) => item.label)).toEqual([
      'Alimentación 117%',
      'Tope de Alimentación',
    ]);
    expect(planned[0]).toMatchObject({
      suggestionKey: 'budget_usage:budget-1',
      prompt: '¿Cómo voy con el presupuesto de Alimentación este mes?',
      badge: {
        kind: 'budget_usage',
        categoryName: 'Alimentación',
        percentUsed: 117,
        limit: '6500.00',
        currency: 'DOP',
      },
    });
    expect(planned[1]).toMatchObject({
      suggestionKey: 'budget_limit:budget-1',
      badge: { kind: 'budget_limit', limit: '6500.00' },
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
    });
    expect(planned[0]).not.toHaveProperty('action');
  });

  it('propone el tope que deja el gasto en el umbral, redondeado a la unidad', () => {
    expect(proposedBudgetLimit(budget())).toBe('9507.00');
    expect(
      proposedBudgetLimit(
        budget({ spentAmount: '5000.00', alertThresholdPct: 50 }),
      ),
    ).toBe('10000.00');
  });

  it('usa el tope guardado y no el efectivo con arrastre', () => {
    const limit = planBudgetSuggestions([
      budget({ spentAmount: '7800.00', effectiveLimit: '7000.00' }),
    ])[1];

    expect(limit?.badge.limit).toBe('7000.00');
    expect(limit?.action?.arguments).toMatchObject({
      currentLimit: '6500.00',
      spentAmount: '7800.00',
      proposedLimit: '9750.00',
    });
  });

  it('sube al siguiente múltiplo de 100 cuando el gasto está justo en el umbral', () => {
    const limit = planBudgetSuggestions([
      budget({ spentAmount: '5200.00', percentUsed: 80 }),
    ])[1];

    expect(limit?.action?.arguments).toMatchObject({
      currentLimit: '6500.00',
      proposedLimit: '6600.00',
      reason: 'Con 6600.00 quedarías en un 78.8% y saldrías de la alerta.',
    });
  });

  it('amplía un paso cuando el presupuesto no tiene umbral de alerta', () => {
    const limit = planBudgetSuggestions([
      budget({ alertThresholdPct: 0, percentUsed: 117 }),
    ])[1];

    expect(limit?.action?.arguments).toMatchObject({
      proposedLimit: '6600.00',
      reason: 'Con 6600.00 amplías el margen del presupuesto.',
    });
  });

  it('no propone nada si ningún presupuesto llegó a su umbral', () => {
    expect(
      planBudgetSuggestions([
        budget({ percentUsed: 53, isOverLimit: false, alertThresholdPct: 80 }),
      ]),
    ).toEqual([]);
  });

  it('incluye los presupuestos en su umbral de alerta', () => {
    const planned = planBudgetSuggestions([
      budget({
        percentUsed: 80,
        isOverLimit: false,
        alertThresholdPct: 80,
        categoryName: 'Suscripciones',
        effectiveLimit: '1270.00',
      }),
    ]);

    expect(planned[0]?.label).toBe('Suscripciones 80%');
  });

  it('respeta el tope de tres sugerencias en el orden del mockup', () => {
    const planned = planBudgetSuggestions([
      budget({ budgetId: 'uno', categoryName: 'Alimentación' }),
      budget({ budgetId: 'dos', categoryName: 'Transporte', percentUsed: 130 }),
      budget({ budgetId: 'tres', categoryName: 'Cafetería', percentUsed: 95 }),
    ]);

    expect(planned.map((item) => item.label)).toEqual([
      'Alimentación 117%',
      'Tope de Alimentación',
      'Transporte 130%',
    ]);
  });

  it('deja la clave estable aunque cambien porcentaje y tope', () => {
    const first = planBudgetSuggestions([budget()])[0];
    const later = planBudgetSuggestions([
      budget({ percentUsed: 140, effectiveLimit: '9000.00' }),
    ])[0];

    expect(later?.suggestionKey).toBe(first?.suggestionKey);
    expect(later?.label).not.toBe(first?.label);
  });

  it('formatea el porcentaje con un decimal como máximo', () => {
    expect(formatPercentLabel(117)).toBe('117%');
    expect(formatPercentLabel(117.456)).toBe('117.5%');
    expect(formatPercentLabel(99.9)).toBe('99.9%');
  });
});
