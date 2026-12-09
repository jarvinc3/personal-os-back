import {
  aiToolLabels,
  labelledCapabilities,
  toolCallEffect,
  toolCallLabel,
  toolStartLabel,
  toolSummary,
} from './ai-tool-labels';

describe('aiToolLabels', () => {
  it('nombra el mes del resumen en gerundio y en pasado', () => {
    const labels = aiToolLabels({
      capabilityId: 'finance_monthly_summary',
      arguments: { month: '2026-12' },
    });

    expect(labels).toEqual({
      start: 'Consultando el resumen de diciembre…',
      end: 'Consulté el resumen de diciembre',
      failure: 'No pude leer el resumen de diciembre',
      summary: 'Resumen del mes',
    });
  });

  it('nombra el mes de los presupuestos y cae al genérico sin mes válido', () => {
    expect(
      aiToolLabels({
        capabilityId: 'finance_budget_overview',
        arguments: { month: '2026-07' },
      })?.end,
    ).toBe('Consulté los presupuestos de julio');
    expect(
      aiToolLabels({
        capabilityId: 'finance_budget_overview',
        arguments: { month: 'julio' },
      })?.end,
    ).toBe('Consulté los presupuestos del mes');
    expect(
      aiToolLabels({
        capabilityId: 'finance_budget_overview',
        arguments: {},
      })?.end,
    ).toBe('Consulté los presupuestos del mes');
  });

  it('en una escritura dice que deja el cambio para confirmar', () => {
    const labels = aiToolLabels({
      capabilityId: 'finance_budget_update_limit',
      arguments: { categoryName: 'Alimentación' },
    });

    expect(labels).toEqual({
      start: 'Preparando el tope de Alimentación…',
      end: 'Dejé el tope de Alimentación para confirmar',
      failure: 'No pude preparar el tope de Alimentación',
      summary: 'Cambio de tope',
    });
  });

  it('no repite argumentos sensibles ni importes en la etiqueta', () => {
    const labels = aiToolLabels({
      capabilityId: 'finance_budget_update_limit',
      arguments: {
        categoryName: 'Alimentación',
        budgetId: '0f5a1b0c-3c9c-4c58-b0e6-9c4b1e2a7d10',
        accountNumber: '1234567890123456',
        proposedLimit: '8000.00',
      },
    });

    expect(JSON.stringify(labels)).not.toContain('1234567890123456');
    expect(JSON.stringify(labels)).not.toContain('8000.00');
    expect(JSON.stringify(labels)).not.toContain('0f5a1b0c');
  });

  it('usa textos genéricos para una capacidad sin registro', () => {
    expect(
      aiToolLabels({ capabilityId: 'unknown_tool', arguments: {} }),
    ).toBeNull();
    expect(
      toolStartLabel({ capabilityId: 'unknown_tool', arguments: {} }),
    ).toBe('Consultando tus datos…');
    expect(
      toolCallLabel({
        capabilityId: 'unknown_tool',
        arguments: {},
        ok: false,
      }),
    ).toBe('No pude completar esa consulta');
    expect(toolSummary({ capabilityId: 'unknown_tool', arguments: {} })).toBe(
      'Consulta',
    );
    expect(toolCallEffect('unknown_tool')).toBe('READ');
  });

  it('declara el efecto de cada capacidad con etiqueta', () => {
    expect(labelledCapabilities()).toEqual([
      { capabilityId: 'finance_monthly_summary', effect: 'READ' },
      { capabilityId: 'finance_budget_overview', effect: 'READ' },
      { capabilityId: 'finance_budget_update_limit', effect: 'WRITE' },
    ]);
  });
});
