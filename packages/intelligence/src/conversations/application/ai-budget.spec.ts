import {
  AI_BUDGET_USAGE_STATE,
  aiBudgetDayBounds,
  aiBudgetState,
  aiBudgetUsage,
} from './ai-budget';

const RESET_AT = new Date('2026-12-09T04:00:00.000Z');

describe('aiBudgetDayBounds', () => {
  it('cuenta el día en la zona del usuario, no en UTC', () => {
    const bounds = aiBudgetDayBounds({
      now: new Date('2026-12-08T02:30:00.000Z'),
      timezone: 'America/Santo_Domingo',
    });

    // 02:30 UTC del día 8 son las 22:30 del día 7 en Santo Domingo (UTC-4).
    expect(bounds.from.toISOString()).toBe('2026-12-07T04:00:00.000Z');
    expect(bounds.to.toISOString()).toBe('2026-12-08T04:00:00.000Z');
  });

  it('sin zona guardada usa UTC', () => {
    const bounds = aiBudgetDayBounds({
      now: new Date('2026-12-08T02:30:00.000Z'),
      timezone: null,
    });

    expect(bounds.from.toISOString()).toBe('2026-12-08T00:00:00.000Z');
    expect(bounds.to.toISOString()).toBe('2026-12-09T00:00:00.000Z');
  });

  it('cruza el fin de mes sin saltarse días', () => {
    const bounds = aiBudgetDayBounds({
      now: new Date('2026-12-31T18:00:00.000Z'),
      timezone: 'UTC',
    });

    expect(bounds.from.toISOString()).toBe('2026-12-31T00:00:00.000Z');
    expect(bounds.to.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});

describe('aiBudgetState', () => {
  it('es normal por debajo del 80 %', () => {
    expect(aiBudgetState({ costUsd: 0.79, limitUsd: 1 })).toBe(
      AI_BUDGET_USAGE_STATE.NORMAL,
    );
  });

  it('avisa desde el 80 % exacto y antes del 100 %', () => {
    expect(aiBudgetState({ costUsd: 0.8, limitUsd: 1 })).toBe(
      AI_BUDGET_USAGE_STATE.WARNING,
    );
    expect(aiBudgetState({ costUsd: 0.999, limitUsd: 1 })).toBe(
      AI_BUDGET_USAGE_STATE.WARNING,
    );
  });

  it('se agota desde el 100 % exacto', () => {
    expect(aiBudgetState({ costUsd: 1, limitUsd: 1 })).toBe(
      AI_BUDGET_USAGE_STATE.EXHAUSTED,
    );
    expect(aiBudgetState({ costUsd: 1.5, limitUsd: 1 })).toBe(
      AI_BUDGET_USAGE_STATE.EXHAUSTED,
    );
  });
});

describe('aiBudgetUsage', () => {
  it('devuelve porcentaje, restante, estado y reinicio sin dólares', () => {
    expect(
      aiBudgetUsage({ costUsd: 0.74, limitUsd: 1, resetAt: RESET_AT }),
    ).toEqual({
      usedPercent: 74,
      remainingPercent: 26,
      state: AI_BUDGET_USAGE_STATE.NORMAL,
      resetAt: '2026-12-09T04:00:00.000Z',
    });
  });

  it('trunca el porcentaje para no adelantar el umbral', () => {
    const usage = aiBudgetUsage({
      costUsd: 0.799,
      limitUsd: 1,
      resetAt: RESET_AT,
    });

    expect(usage.usedPercent).toBe(79);
    expect(usage.state).toBe(AI_BUDGET_USAGE_STATE.NORMAL);
  });

  it('no pasa del 100 % aunque el gasto supere el presupuesto', () => {
    const usage = aiBudgetUsage({
      costUsd: 1.5,
      limitUsd: 1,
      resetAt: RESET_AT,
    });

    expect(usage.usedPercent).toBe(100);
    expect(usage.remainingPercent).toBe(0);
    expect(usage.state).toBe(AI_BUDGET_USAGE_STATE.EXHAUSTED);
  });

  it('con presupuesto cero queda agotado al 100 %', () => {
    expect(
      aiBudgetUsage({ costUsd: 0, limitUsd: 0, resetAt: RESET_AT }),
    ).toMatchObject({
      usedPercent: 100,
      remainingPercent: 0,
      state: AI_BUDGET_USAGE_STATE.EXHAUSTED,
    });
  });
});
