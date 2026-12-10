import type {
  BankEmailEvaluationFieldScore,
  BankEmailEvaluationReport,
  BankEmailEvaluationScore,
} from './bank-email-evaluation-report';

function percent(value: number | null): string {
  return value === null ? '—' : `${(value * 100).toFixed(1)} %`;
}

function scoreRow({
  label,
  score,
}: {
  label: string;
  score: BankEmailEvaluationScore;
}): string {
  return `| ${label} | ${score.cases} | ${percent(score.classificationAccuracy)} | ${percent(score.fieldAccuracy)} | ${score.passedCases}/${score.cases} |`;
}

function fieldRow({
  field,
  score,
}: {
  field: string;
  score: BankEmailEvaluationFieldScore;
}): string {
  return `| \`${field}\` | ${score.expected} | ${score.correct} | ${percent(score.accuracy)} |`;
}

function failureLines(report: BankEmailEvaluationReport): string[] {
  const lines: string[] = [];
  for (const outcome of report.cases) {
    if (
      outcome.error === null &&
      outcome.classificationMatch &&
      outcome.fieldResults.every((field) => field.match)
    ) {
      continue;
    }
    const reason =
      outcome.error ??
      outcome.fieldResults
        .filter((field) => !field.match)
        .map(
          (field) =>
            `${field.field}: esperado ${JSON.stringify(field.expected)}, obtenido ${JSON.stringify(field.actual)}`,
        )
        .join('; ');
    lines.push(
      `- **${outcome.id}** (${outcome.bank}): ${reason || 'clasificación distinta'}`,
    );
  }
  return lines;
}

export function renderBankEmailEvaluationMarkdown(
  report: BankEmailEvaluationReport,
): string {
  const failures = failureLines(report);
  const lines = [
    '# Evaluación de correos bancarios',
    '',
    `Conjunto ${report.datasetVersion} · ${report.cases.length} correos · ${report.requestedProvider ?? 'proveedor configurado'} / ${report.requestedModel ?? 'modelo configurado'}`,
    '',
    '## Totales',
    '',
    '| Corte | Casos | Clasificación | Campos | Casos completos |',
    '| --- | ---: | ---: | ---: | ---: |',
    scoreRow({ label: 'Todos', score: report.totals }),
    '',
    '## Por banco',
    '',
    '| Banco | Casos | Clasificación | Campos | Casos completos |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...Object.entries(report.byBank).map(([bank, score]) =>
      scoreRow({ label: bank, score }),
    ),
    '',
    '## Por tipo semántico',
    '',
    '| Tipo | Casos | Clasificación | Campos | Casos completos |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...Object.entries(report.bySemanticType).map(([type, score]) =>
      scoreRow({ label: type, score }),
    ),
    '',
    '## Por campo extraído',
    '',
    '| Campo | Esperados | Correctos | Precisión |',
    '| --- | ---: | ---: | ---: |',
    ...Object.entries(report.byField).map(([field, score]) =>
      fieldRow({ field, score }),
    ),
    '',
    `Costo: ${report.cost.costUsd} USD · ${report.cost.calls} llamadas · ${report.cost.inputTokens} tokens de entrada · ${report.cost.outputTokens} tokens de salida${report.cost.unknownPricing ? ' · precio incompleto' : ''}.`,
    '',
    '## Casos con fallas',
    '',
    ...(failures.length > 0 ? failures : ['Sin fallas.']),
    '',
  ];
  return lines.join('\n');
}
