import {
  AI_EVALUATION_ARGS_MATCH,
  AI_EVALUATION_TOOL_MATCH,
} from './agent-evaluation-matcher';
import { AI_EVALUATION_PREVIEW_MATCH } from './agent-evaluation-preview';
import type {
  AiEvaluationCaseOutcome,
  AiEvaluationComparisonRow,
  AiEvaluationReport,
  AiEvaluationScore,
} from './agent-evaluation-report';

/** Tope de casos fallidos que el markdown enumera uno por uno. */
const MAX_LISTED_FAILURES = 12;
const PERCENT_DECIMALS = 1;

const SCORE_HEADER = [
  '| Ámbito | Casos | Herramienta | Argumentos | Vista previa | Precisión |',
  '| ------ | ----: | ----------- | ---------: | ------------ | --------- |',
].join('\n');

function formatPercent(value: number | null): string {
  if (value === null) {
    return '—';
  }
  return `${(value * 100).toFixed(PERCENT_DECIMALS)} %`;
}

function scoreRow({
  label,
  score,
}: {
  label: string;
  score: AiEvaluationScore;
}) {
  return `| ${label} | ${score.evaluated} | ${formatPercent(score.toolAccuracy)} | ${score.argsCorrect}/${score.argsEvaluated} | ${score.previewCorrect}/${score.previewEvaluated} | ${formatPercent(score.argsAccuracy)} |`;
}

function scoreTable(
  scores: Readonly<Record<string, AiEvaluationScore>>,
): string {
  const rows = Object.entries(scores).map(([label, score]) =>
    scoreRow({ label, score }),
  );
  return [SCORE_HEADER, ...rows].join('\n');
}

function failureReason(outcome: AiEvaluationCaseOutcome): string {
  if (outcome.error) {
    return `error: ${outcome.error}`;
  }
  if (outcome.previewError) {
    return `error en la vista previa: ${outcome.previewError}`;
  }
  if (outcome.previewMatch === AI_EVALUATION_PREVIEW_MATCH.MISS) {
    return `la vista previa no coincide: ${outcome.actualPreview ? JSON.stringify(outcome.actualPreview) : 'no se calculó'}`;
  }
  return `esperaba ${outcome.expectedTool ?? 'ninguna herramienta'} y usó ${outcome.actualTool ?? 'ninguna'}`;
}

function failuresSection(outcomes: readonly AiEvaluationCaseOutcome[]): string {
  const failures = outcomes.filter(
    (outcome) =>
      outcome.error !== null ||
      outcome.previewError !== null ||
      (!outcome.toolUnavailable &&
        (outcome.toolMatch === AI_EVALUATION_TOOL_MATCH.MISS ||
          outcome.argsMatch === AI_EVALUATION_ARGS_MATCH.MISS ||
          outcome.previewMatch === AI_EVALUATION_PREVIEW_MATCH.MISS)),
  );
  if (failures.length === 0) {
    return 'Sin fallos en esta ejecución.';
  }
  const listed = failures
    .slice(0, MAX_LISTED_FAILURES)
    .map(
      (failure) =>
        `- \`${failure.id}\` «${failure.prompt}» → ${failureReason(failure)}`,
    );
  const pending = failures.length - listed.length;
  return [
    ...listed,
    ...(pending > 0
      ? [`- y ${pending} caso(s) más con el mismo criterio.`]
      : []),
  ].join('\n');
}

function uncoveredSection(report: AiEvaluationReport): string {
  if (report.uncoveredTools.length === 0) {
    return 'Todas las capacidades registradas tienen casos.';
  }
  return report.uncoveredTools.map((toolId) => `- \`${toolId}\``).join('\n');
}

/** Informe en markdown: lo que se lee en la salida del trabajo nocturno. */
export function renderEvaluationReportMarkdown(
  report: AiEvaluationReport,
): string {
  const { totals, cost } = report;
  const costLine = cost.unknownPricing
    ? 'incompleto (hay modelos sin tarifa publicada)'
    : `US$ ${cost.costUsd}`;
  return [
    `# Evaluación del agente — ${report.generatedAt}`,
    '',
    `- Conjunto: \`${report.datasetVersion}\` con ${report.outcomes.length} casos.`,
    `- Tarea: \`${report.task}\`; proveedor pedido: ${report.requestedProvider ?? 'cualquiera'}; modelo pedido: ${report.requestedModel ?? 'el de la tarea'}.`,
    `- Llamadas al modelo: ${cost.calls}; tokens ${cost.inputTokens} de entrada y ${cost.outputTokens} de salida; costo ${costLine}.`,
    `- Casos sin la herramienta esperada: ${totals.toolUnavailable}.`,
    '',
    '## Totales',
    '',
    scoreTable({ total: totals }),
    '',
    '## Por lote',
    '',
    scoreTable(report.byLot),
    '',
    '## Por modelo',
    '',
    scoreTable(report.byModel),
    '',
    '## Por módulo',
    '',
    scoreTable(report.byModule),
    '',
    '## Por tipo de pedido',
    '',
    scoreTable(report.byIntent),
    '',
    '## Por forma de escribir',
    '',
    scoreTable(report.byWording),
    '',
    '## Fallos',
    '',
    failuresSection(report.outcomes),
    '',
    '## Capacidades sin casos',
    '',
    uncoveredSection(report),
    '',
  ].join('\n');
}

function accuracyDelta({
  base,
  candidate,
}: {
  base: number | null;
  candidate: number | null;
}): string {
  if (base === null || candidate === null) {
    return '—';
  }
  const points = (candidate - base) * 100;
  const sign = points > 0 ? '+' : '';
  return `${sign}${points.toFixed(PERCENT_DECIMALS)} pp`;
}

export function renderEvaluationComparison({
  base,
  candidate,
  rows,
}: {
  base: AiEvaluationReport;
  candidate: AiEvaluationReport;
  rows: readonly AiEvaluationComparisonRow[];
}): string {
  const body = rows.map((row) =>
    [
      `| ${row.model}`,
      `${formatPercent(row.baseToolAccuracy)} → ${formatPercent(row.candidateToolAccuracy)} (${accuracyDelta({ base: row.baseToolAccuracy, candidate: row.candidateToolAccuracy })})`,
      `${formatPercent(row.baseArgsAccuracy)} → ${formatPercent(row.candidateArgsAccuracy)} (${accuracyDelta({ base: row.baseArgsAccuracy, candidate: row.candidateArgsAccuracy })}) |`,
    ].join(' | '),
  );
  return [
    '## Comparación de ejecuciones',
    '',
    `Base: ${base.generatedAt} (\`${base.datasetVersion}\`). Candidata: ${candidate.generatedAt} (\`${candidate.datasetVersion}\`).`,
    '',
    '| Modelo | Herramienta | Argumentos |',
    '| ------ | ----------- | ---------: |',
    ...body,
    '',
  ].join('\n');
}
