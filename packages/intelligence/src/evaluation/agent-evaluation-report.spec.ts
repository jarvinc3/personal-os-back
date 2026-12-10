import {
  AI_EVALUATION_INTENT,
  AI_EVALUATION_WORDING,
} from './agent-evaluation-case';
import {
  AI_EVALUATION_ARGS_MATCH,
  AI_EVALUATION_TOOL_MATCH,
} from './agent-evaluation-matcher';
import { AI_EVALUATION_PREVIEW_MATCH } from './agent-evaluation-preview';
import {
  buildEvaluationReport,
  compareEvaluationReports,
  scoreOutcomes,
  type AiEvaluationCaseOutcome,
} from './agent-evaluation-report';
import {
  renderEvaluationComparison,
  renderEvaluationReportMarkdown,
} from './agent-evaluation-markdown';

function outcome(
  overrides: Partial<AiEvaluationCaseOutcome>,
): AiEvaluationCaseOutcome {
  return {
    id: 'case-1',
    moduleSlug: 'finance',
    lot: 1,
    intent: AI_EVALUATION_INTENT.READ,
    wording: AI_EVALUATION_WORDING.DIRECT,
    prompt: '¿Cuánto gasté este mes?',
    expectedTool: 'finance_monthly_summary',
    actualTool: 'finance_monthly_summary',
    toolMatch: AI_EVALUATION_TOOL_MATCH.MATCH,
    actualArgs: { month: '2026-12' },
    argsMatch: AI_EVALUATION_ARGS_MATCH.MATCH,
    calls: [],
    actualPreview: null,
    previewMatch: AI_EVALUATION_PREVIEW_MATCH.NOT_GRADED,
    previewError: null,
    toolUnavailable: false,
    error: null,
    model: 'modelo-a',
    provider: 'Groq',
    rounds: 1,
    latencyMs: 100,
    inputTokens: 1_000,
    outputTokens: 50,
    costUsd: 0.0001,
    ...overrides,
  };
}

describe('scoreOutcomes', () => {
  it('cuenta herramienta y argumentos y deja fuera lo no disponible', () => {
    const score = scoreOutcomes([
      outcome({ id: 'ok' }),
      outcome({
        id: 'mala-herramienta',
        actualTool: 'finance_budget_overview',
        toolMatch: AI_EVALUATION_TOOL_MATCH.MISS,
        argsMatch: AI_EVALUATION_ARGS_MATCH.NOT_GRADED,
      }),
      outcome({
        id: 'sin-argumentos',
        argsMatch: AI_EVALUATION_ARGS_MATCH.MISS,
      }),
      outcome({
        id: 'no-disponible',
        toolUnavailable: true,
        actualTool: null,
        toolMatch: AI_EVALUATION_TOOL_MATCH.MISS,
        argsMatch: AI_EVALUATION_ARGS_MATCH.NOT_GRADED,
      }),
    ]);

    expect(score).toMatchObject({
      cases: 4,
      evaluated: 3,
      toolCorrect: 2,
      argsEvaluated: 2,
      argsCorrect: 1,
      toolUnavailable: 1,
    });
    expect(score.toolAccuracy).toBe(0.6667);
    expect(score.argsAccuracy).toBe(0.5);
  });

  it('no inventa precisión cuando no hay casos', () => {
    expect(scoreOutcomes([])).toMatchObject({
      cases: 0,
      toolAccuracy: null,
      argsAccuracy: null,
    });
  });
});

describe('buildEvaluationReport', () => {
  const report = buildEvaluationReport({
    datasetVersion: 'ai-eval-es-v1',
    generatedAt: '2026-12-15T06:00:00.000Z',
    task: 'AI_CHAT',
    requestedProvider: 'groq',
    requestedModel: null,
    outcomes: [
      outcome({ id: 'a', model: 'modelo-a', costUsd: 0.0002, latencyMs: 120 }),
      outcome({
        id: 'b',
        model: 'modelo-b',
        toolMatch: AI_EVALUATION_TOOL_MATCH.MISS,
        argsMatch: AI_EVALUATION_ARGS_MATCH.NOT_GRADED,
        costUsd: null,
      }),
      outcome({
        id: 'c',
        intent: AI_EVALUATION_INTENT.WRITE,
        model: 'modelo-b',
      }),
    ],
  });

  it('agrupa por módulo, modelo, tipo y forma de escribir', () => {
    expect(report.byModule.finance?.evaluated).toBe(3);
    expect(report.byModel['modelo-a']?.toolAccuracy).toBe(1);
    expect(report.byModel['modelo-b']?.toolAccuracy).toBe(0.5);
    expect(report.byIntent.WRITE?.evaluated).toBe(1);
    expect(report.byWording.DIRECT?.evaluated).toBe(3);
  });

  it('suma llamadas, tokens y costo, y avisa si falta una tarifa', () => {
    expect(report.cost).toMatchObject({
      calls: 3,
      inputTokens: 3_000,
      outputTokens: 150,
      unknownPricing: true,
    });
    expect(report.cost.costUsd).toBeCloseTo(0.0003, 6);
  });

  it('escribe el markdown con los totales y los fallos', () => {
    const markdown = renderEvaluationReportMarkdown(report);

    expect(markdown).toContain('Evaluación del agente');
    expect(markdown).toContain('## Por modelo');
    expect(markdown).toContain('`b`');
    expect(markdown).toContain('50.0 %');
  });

  it('compara dos ejecuciones por modelo con su diferencia en puntos', () => {
    const base = buildEvaluationReport({
      datasetVersion: 'ai-eval-es-v1',
      generatedAt: '2026-12-14T06:00:00.000Z',
      task: 'AI_CHAT',
      requestedProvider: null,
      requestedModel: null,
      outcomes: [
        outcome({
          model: 'modelo-a',
          toolMatch: AI_EVALUATION_TOOL_MATCH.MISS,
          argsMatch: AI_EVALUATION_ARGS_MATCH.NOT_GRADED,
        }),
      ],
    });
    const rows = compareEvaluationReports({ base, candidate: report });

    expect(rows.map((row) => row.model)).toEqual(['modelo-a', 'modelo-b']);
    expect(rows[0]).toMatchObject({
      baseToolAccuracy: 0,
      candidateToolAccuracy: 1,
      baseArgsAccuracy: null,
    });
    expect(
      renderEvaluationComparison({ base, candidate: report, rows }),
    ).toContain('+100.0 pp');
  });
});
