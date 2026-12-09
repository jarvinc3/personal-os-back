import {
  actionRetentionCutoff,
  actionSummary,
  groupActionsForRedaction,
} from './ai-action-retention';

describe('actionRetentionCutoff', () => {
  it('retrocede 12 meses en UTC', () => {
    expect(actionRetentionCutoff(new Date('2026-12-09T10:00:00.000Z'))).toEqual(
      new Date('2025-12-09T10:00:00.000Z'),
    );
  });
});

describe('actionSummary', () => {
  it('conserva el éxito sin el después', () => {
    expect(
      actionSummary({ ok: true, data: { limitAmount: '8000.00' } }),
    ).toEqual({ ok: true });
  });

  it('conserva el código de error', () => {
    expect(actionSummary({ ok: false, error: 'BUDGET_NOT_FOUND' })).toEqual({
      ok: false,
      error: 'BUDGET_NOT_FOUND',
    });
  });

  it('sin resultado no inventa un resumen', () => {
    expect(actionSummary(null)).toBeNull();
    expect(actionSummary('texto')).toBeNull();
    expect(actionSummary([1, 2])).toBeNull();
  });
});

describe('groupActionsForRedaction', () => {
  it('agrupa las acciones por resumen', () => {
    const groups = groupActionsForRedaction([
      { id: 'a', result: { ok: true, data: { id: 'x' } } },
      { id: 'b', result: { ok: false, error: 'ACTION_TIMEOUT' } },
      { id: 'c', result: { ok: true } },
      { id: 'd', result: null },
    ]);

    expect(groups).toEqual([
      { summary: { ok: true }, ids: ['a', 'c'] },
      { summary: { ok: false, error: 'ACTION_TIMEOUT' }, ids: ['b'] },
      { summary: null, ids: ['d'] },
    ]);
  });
});
