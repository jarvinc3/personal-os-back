import { NotFoundException } from '@nestjs/common';
import { AiCapabilityError } from '@personal-os/contracts';
import {
  budgetOverviewDefinition,
  executeBudgetOverview,
  budgetRowsForMonth,
} from './finance-budget-overview';
import {
  budgetUpdateLimitDefinition,
  budgetUpdateLimitUndo,
  budgetUpdateLimitUndoCheck,
  budgetUpdateLimitUndoCheckBatch,
  executeBudgetUpdateLimit,
} from './finance-budget-update-limit';

const BUDGET_ID = '0f5a1b0c-3c9c-4c58-b0e6-9c4b1e2a7d10';

/** Las definiciones piden su manejador; estas pruebas solo miran el esquema. */
const unusedHandler = jest.fn();

function limitDefinition() {
  return budgetUpdateLimitDefinition({
    handler: unusedHandler,
    undo: jest.fn().mockResolvedValue({ budgetId: BUDGET_ID }),
    undoCheck: jest.fn().mockResolvedValue(null),
    undoCheckBatch: jest.fn().mockResolvedValue(new Map()),
  });
}

function budgetRow(overrides: Record<string, unknown> = {}) {
  return {
    id: BUDGET_ID,
    name: null,
    category: { name: 'Alimentación' },
    amountLimit: '6500',
    amountSpent: '7605',
    effectiveLimit: '6500',
    periodStart: new Date('2026-12-01T00:00:00.000Z'),
    periodEnd: new Date('2026-12-31T00:00:00.000Z'),
    ...overrides,
  };
}

function validProposal(overrides: Record<string, unknown> = {}) {
  return {
    budgetId: BUDGET_ID,
    categoryName: 'Alimentación',
    currency: 'DOP',
    spentAmount: '7605.00',
    currentLimit: '6500.00',
    proposedLimit: '8000.00',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    reason: 'Con 8000 saldrías de la alerta.',
    ...overrides,
  };
}

describe('finance_budget_overview', () => {
  it('calcula el porcentaje usado y marca el sobregasto del mes', async () => {
    const facade = {
      getBaseCurrency: jest.fn().mockResolvedValue('DOP'),
      listBudgets: jest.fn().mockResolvedValue([budgetRow()]),
    };

    await expect(
      executeBudgetOverview({
        facade: facade as never,
        userId: 'user-1',
        timeZone: 'America/Santo_Domingo',
        now: new Date('2026-12-15T12:00:00.000Z'),
        args: { month: '2026-12' },
      }),
    ).resolves.toEqual({
      month: '2026-12',
      baseCurrency: 'DOP',
      budgets: [
        {
          budgetId: BUDGET_ID,
          categoryName: 'Alimentación',
          currency: 'DOP',
          spentAmount: '7605.00',
          limitAmount: '6500.00',
          effectiveLimit: '6500.00',
          percentUsed: 117,
          isOverLimit: true,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
        },
      ],
    });
  });

  it('usa el mes actual del usuario cuando no se pide uno', async () => {
    const facade = {
      getBaseCurrency: jest.fn().mockResolvedValue('DOP'),
      listBudgets: jest.fn().mockResolvedValue([]),
    };

    const overview = await executeBudgetOverview({
      facade: facade as never,
      userId: 'user-1',
      timeZone: 'America/Santo_Domingo',
      now: new Date('2026-12-01T02:00:00.000Z'),
      args: {},
    });

    expect(overview).toMatchObject({ month: '2026-11' });
  });

  it('deja fuera los presupuestos de otro periodo', () => {
    const rows = budgetRowsForMonth({
      budgets: [
        budgetRow(),
        budgetRow({
          id: 'noviembre',
          periodStart: new Date('2026-11-01T00:00:00.000Z'),
          periodEnd: new Date('2026-11-30T00:00:00.000Z'),
        }),
      ],
      month: '2026-12',
      baseCurrency: 'DOP',
    });

    expect(rows.map((row) => row.budgetId)).toEqual([BUDGET_ID]);
  });

  it('ordena de mayor a menor uso y calcula con el tope efectivo', () => {
    const rows = budgetRowsForMonth({
      budgets: [
        budgetRow({
          id: 'transporte',
          effectiveLimit: '4000',
          amountSpent: '2120',
        }),
        budgetRow({ id: 'alimentacion' }),
      ],
      month: '2026-12',
      baseCurrency: 'DOP',
    });

    expect(rows.map((row) => row.budgetId)).toEqual([
      'alimentacion',
      'transporte',
    ]);
    expect(rows[1]).toMatchObject({ percentUsed: 53, isOverLimit: false });
  });

  it('rechaza un mes mal escrito', () => {
    const definition = budgetOverviewDefinition({ handler: unusedHandler });

    expect(() => definition.validateInput({ month: '2026-13' })).toThrow();
    expect(() => definition.validateInput({ otro: true })).toThrow();
  });
});

describe('finance_budget_update_limit', () => {
  function setup({
    budget = budgetRow(),
    baseCurrency = 'DOP',
  }: { budget?: unknown; baseCurrency?: string } = {}) {
    const facade = {
      getBaseCurrency: jest.fn().mockResolvedValue(baseCurrency),
      getBudget: jest.fn().mockResolvedValue(budget),
      updateBudget: jest.fn().mockResolvedValue(
        budgetRow({
          amountLimit: '8000',
          amountSpent: '7605',
          effectiveLimit: '8000',
        }),
      ),
    };
    return { facade };
  }

  it('declara la acción con título, reversibilidad y confirmación', () => {
    expect(limitDefinition()).toMatchObject({
      id: 'finance_budget_update_limit',
      effect: 'WRITE',
      actionPolicy: 'CONFIRM_REQUIRED',
      title: 'Cambiar el tope de un presupuesto',
      reversibility: 'REVERSIBLE',
      confirmation: 'USER_PREFERENCE',
    });
  });

  it('genera el esquema de la herramienta desde la validación de la entrada', () => {
    const definition = limitDefinition();
    const schema = definition.inputSchema as {
      properties: Record<string, unknown>;
      required: string[];
      additionalProperties?: boolean;
    };
    const accepted = Object.keys(validProposal()).sort();

    expect(Object.keys(schema.properties).sort()).toEqual(accepted);
    expect([...schema.required].sort()).toEqual(accepted);
    expect(schema.additionalProperties).toBe(false);
    // Lo que el esquema cierra, la validación también lo rechaza.
    expect(() =>
      definition.validateInput({ ...validProposal(), sobra: 'dato' }),
    ).toThrow();
  });

  it('aplica el tope nuevo y devuelve el resultado validado', async () => {
    const { facade } = setup();
    const definition = limitDefinition();

    const output = await executeBudgetUpdateLimit({
      facade: facade as never,
      userId: 'user-1',
      args: definition.validateInput(validProposal()),
    });

    expect(facade.updateBudget).toHaveBeenCalledWith('user-1', BUDGET_ID, {
      amountLimit: 8000,
    });
    expect(output).toMatchObject({
      budgetId: BUDGET_ID,
      previousLimit: '6500.00',
      limitAmount: '8000.00',
      percentUsed: 95.06,
    });
  });

  it('rechaza un presupuesto que no es del usuario', async () => {
    const { facade } = setup();
    facade.getBudget.mockRejectedValue(new NotFoundException('no está'));

    await expect(
      executeBudgetUpdateLimit({
        facade: facade as never,
        userId: 'user-1',
        args: validProposal(),
      }),
    ).rejects.toMatchObject({ code: 'BUDGET_NOT_FOUND' });
    expect(facade.updateBudget).not.toHaveBeenCalled();
  });

  it('rechaza un cambio de moneda', async () => {
    const { facade } = setup({ baseCurrency: 'USD' });

    await expect(
      executeBudgetUpdateLimit({
        facade: facade as never,
        userId: 'user-1',
        args: validProposal(),
      }),
    ).rejects.toMatchObject({ code: 'BUDGET_CURRENCY_MISMATCH' });
    expect(facade.updateBudget).not.toHaveBeenCalled();
  });

  it('rechaza la propuesta si el tope vigente ya cambió', async () => {
    const { facade } = setup({
      budget: budgetRow({ amountLimit: '7000', effectiveLimit: '7000' }),
    });

    await expect(
      executeBudgetUpdateLimit({
        facade: facade as never,
        userId: 'user-1',
        args: validProposal(),
      }),
    ).rejects.toMatchObject({ code: 'BUDGET_LIMIT_CHANGED' });
    expect(facade.updateBudget).not.toHaveBeenCalled();
  });

  it('rechaza un tope nuevo en cero o igual al vigente', () => {
    const definition = limitDefinition();

    expect(() =>
      definition.validateInput(validProposal({ proposedLimit: '0.00' })),
    ).toThrow();
    expect(() =>
      definition.validateInput(validProposal({ proposedLimit: '6500.00' })),
    ).toThrow();
    expect(() =>
      definition.validateInput(validProposal({ proposedLimit: '-10' })),
    ).toThrow();
  });

  it('rechaza montos con más de dos decimales o una moneda inválida', () => {
    const definition = limitDefinition();

    expect(() =>
      definition.validateInput(validProposal({ proposedLimit: '8000.555' })),
    ).toThrow();
    expect(() =>
      definition.validateInput(validProposal({ currency: 'dop' })),
    ).toThrow();
    expect(() =>
      definition.validateInput(validProposal({ reason: '' })),
    ).toThrow();
  });

  it('expone el error de dominio con su código', () => {
    const error = new AiCapabilityError('BUDGET_LIMIT_CHANGED', 'cambió');

    expect(error.code).toBe('BUDGET_LIMIT_CHANGED');
  });
});

describe('deshacer finance_budget_update_limit', () => {
  const applied = {
    payload: validProposal(),
    appliedResult: { limitAmount: '8000.00', previousLimit: '6500.00' },
    executedAt: new Date('2026-12-09T10:00:00.000Z'),
  };

  it('se puede deshacer mientras el tope siga en el valor aplicado', async () => {
    const facade = {
      getBudget: jest
        .fn()
        .mockResolvedValue(budgetRow({ amountLimit: '8000' })),
    };

    const undoCheck = budgetUpdateLimitUndoCheck({ facade: facade as never });

    await expect(
      undoCheck({ userId: 'user-1' } as never, applied),
    ).resolves.toBeNull();
  });

  it('no se deshace si el tope cambió después', async () => {
    const facade = {
      getBudget: jest
        .fn()
        .mockResolvedValue(budgetRow({ amountLimit: '9000' })),
    };

    const undoCheck = budgetUpdateLimitUndoCheck({ facade: facade as never });

    await expect(
      undoCheck({ userId: 'user-1' } as never, applied),
    ).resolves.toBe('UNDO_TARGET_CHANGED');
  });

  it('no se deshace si el presupuesto ya no existe', async () => {
    const facade = {
      getBudget: jest
        .fn()
        .mockRejectedValue(new NotFoundException('Presupuesto no encontrado')),
    };

    const undoCheck = budgetUpdateLimitUndoCheck({ facade: facade as never });

    await expect(
      undoCheck({ userId: 'user-1' } as never, applied),
    ).resolves.toBe('UNDO_TARGET_MISSING');
  });

  it('devuelve el presupuesto al tope anterior y lo registra', async () => {
    const updateBudget = jest
      .fn()
      .mockResolvedValue(
        budgetRow({ amountLimit: '6500', effectiveLimit: '6500' }),
      );
    const facade = { updateBudget };

    const undo = budgetUpdateLimitUndo({ facade: facade as never });

    await expect(undo({ userId: 'user-1' } as never, applied)).resolves.toEqual(
      {
        budgetId: BUDGET_ID,
        restoredLimit: '6500.00',
        undoneLimit: '8000.00',
      },
    );
    expect(updateBudget).toHaveBeenCalledWith('user-1', BUDGET_ID, {
      amountLimit: 6500,
    });
  });
});

describe('comprobar el deshacer de una página de topes', () => {
  const applied = {
    payload: validProposal(),
    appliedResult: { limitAmount: '8000.00', previousLimit: '6500.00' },
    executedAt: new Date('2026-12-09T10:00:00.000Z'),
  };

  function item(actionId: string, budgetId = BUDGET_ID) {
    return {
      actionId,
      input: {
        ...applied,
        payload: { ...applied.payload, budgetId },
      },
    };
  }

  it('lee los topes de la página en una consulta y compara en memoria', async () => {
    const lookupBudgetLimits = jest.fn().mockResolvedValue(
      new Map([
        ['budget-1', '8000.00'],
        ['budget-2', '9000.00'],
      ]),
    );
    const getBudget = jest.fn();
    const facade = { lookupBudgetLimits, getBudget };

    const undoCheckBatch = budgetUpdateLimitUndoCheckBatch({
      facade: facade as never,
    });
    const verdicts = await undoCheckBatch({ userId: 'user-1' } as never, [
      item('action-1', 'budget-1'),
      item('action-2', 'budget-2'),
      item('action-3', 'budget-3'),
    ]);

    expect(lookupBudgetLimits).toHaveBeenCalledTimes(1);
    expect(lookupBudgetLimits).toHaveBeenCalledWith('user-1', [
      'budget-1',
      'budget-2',
      'budget-3',
    ]);
    expect(getBudget).not.toHaveBeenCalled();
    expect(verdicts).toEqual(
      new Map([
        ['action-1', null],
        ['action-2', 'UNDO_TARGET_CHANGED'],
        ['action-3', 'UNDO_TARGET_MISSING'],
      ]),
    );
  });

  it('no repite el presupuesto en la consulta cuando varias filas lo tocan', async () => {
    const lookupBudgetLimits = jest
      .fn()
      .mockResolvedValue(new Map([[BUDGET_ID, '8000.00']]));
    const undoCheckBatch = budgetUpdateLimitUndoCheckBatch({
      facade: { lookupBudgetLimits } as never,
    });

    await undoCheckBatch({ userId: 'user-1' } as never, [
      item('action-1'),
      item('action-2'),
    ]);

    expect(lookupBudgetLimits).toHaveBeenCalledWith('user-1', [BUDGET_ID]);
  });

  it('deja sin veredicto la fila guardada sin tope aplicable', async () => {
    const lookupBudgetLimits = jest
      .fn()
      .mockResolvedValue(new Map([[BUDGET_ID, '8000.00']]));
    const undoCheckBatch = budgetUpdateLimitUndoCheckBatch({
      facade: { lookupBudgetLimits } as never,
    });

    const verdicts = await undoCheckBatch({ userId: 'user-1' } as never, [
      {
        actionId: 'action-1',
        input: {
          ...applied,
          appliedResult: null,
          payload: { budgetId: BUDGET_ID },
        },
      },
    ]);

    expect(verdicts.size).toBe(0);
  });
});
