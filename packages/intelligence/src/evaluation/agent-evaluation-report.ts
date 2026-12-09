import type { JsonObject } from '@personal-os/contracts';
import type {
  AiEvaluationIntent,
  AiEvaluationWording,
} from './agent-evaluation-case';
import {
  AI_EVALUATION_ARGS_MATCH,
  AI_EVALUATION_TOOL_MATCH,
  type AiEvaluationArgsMatch,
  type AiEvaluationToolMatch,
} from './agent-evaluation-matcher';

/** Una llamada al modelo que la evaluación observó, sin ejecutarla. */
export type AiEvaluationCall = {
  name: string;
  arguments: JsonObject;
};

/** Lo que pasó con un caso: la decisión del agente y su calificación. */
export type AiEvaluationCaseOutcome = {
  id: string;
  moduleSlug: string;
  intent: AiEvaluationIntent;
  wording: AiEvaluationWording;
  prompt: string;
  expectedTool: string | null;
  actualTool: string | null;
  toolMatch: AiEvaluationToolMatch;
  expectedArgs?: JsonObject;
  actualArgs: JsonObject | null;
  argsMatch: AiEvaluationArgsMatch;
  /** Llamadas del turno en orden; las escrituras quedan como propuesta. */
  calls: readonly AiEvaluationCall[];
  /** La herramienta esperada no estaba en las ofrecidas a este modelo. */
  toolUnavailable: boolean;
  /** El proveedor falló o no devolvió herramienta ni texto. */
  error: string | null;
  model: string | null;
  provider: string | null;
  rounds: number;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  /** Costo en USD del caso; null cuando el modelo no tiene tarifa conocida. */
  costUsd: number | null;
};

/** Precisión de un corte del informe (todo, un módulo, un modelo, un tipo). */
export type AiEvaluationScore = {
  cases: number;
  /** Casos que contaron: sin los que no tenían la herramienta disponible. */
  evaluated: number;
  toolCorrect: number;
  /** Proporción 0..1; null cuando no hay casos evaluados. */
  toolAccuracy: number | null;
  argsEvaluated: number;
  argsCorrect: number;
  argsAccuracy: number | null;
  toolUnavailable: number;
  failed: number;
};

export type AiEvaluationCost = {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  /** Algún caso usó un modelo sin tarifa publicada. */
  unknownPricing: boolean;
  latencyMs: number;
};

export type AiEvaluationReport = {
  datasetVersion: string;
  generatedAt: string;
  task: string;
  /** Proveedor y modelo pedidos; el real de cada caso va en `byModel`. */
  requestedProvider: string | null;
  requestedModel: string | null;
  totals: AiEvaluationScore;
  byModule: Readonly<Record<string, AiEvaluationScore>>;
  byModel: Readonly<Record<string, AiEvaluationScore>>;
  byIntent: Readonly<Record<string, AiEvaluationScore>>;
  byWording: Readonly<Record<string, AiEvaluationScore>>;
  cost: AiEvaluationCost;
  outcomes: readonly AiEvaluationCaseOutcome[];
};

function ratio({ correct, total }: { correct: number; total: number }) {
  if (total === 0) {
    return null;
  }
  return Number((correct / total).toFixed(4));
}

/** Un caso no cuenta cuando su herramienta esperada no se ofreció al modelo. */
export function scoreOutcomes(
  outcomes: readonly AiEvaluationCaseOutcome[],
): AiEvaluationScore {
  const evaluated = outcomes.filter((outcome) => !outcome.toolUnavailable);
  const toolCorrect = evaluated.filter(
    (outcome) => outcome.toolMatch !== AI_EVALUATION_TOOL_MATCH.MISS,
  ).length;
  const gradedArgs = evaluated.filter(
    (outcome) => outcome.argsMatch !== AI_EVALUATION_ARGS_MATCH.NOT_GRADED,
  );
  const argsCorrect = gradedArgs.filter(
    (outcome) => outcome.argsMatch === AI_EVALUATION_ARGS_MATCH.MATCH,
  ).length;
  return {
    cases: outcomes.length,
    evaluated: evaluated.length,
    toolCorrect,
    toolAccuracy: ratio({ correct: toolCorrect, total: evaluated.length }),
    argsEvaluated: gradedArgs.length,
    argsCorrect,
    argsAccuracy: ratio({ correct: argsCorrect, total: gradedArgs.length }),
    toolUnavailable: outcomes.length - evaluated.length,
    failed: outcomes.filter((outcome) => outcome.error !== null).length,
  };
}

function groupOutcomes({
  outcomes,
  key,
}: {
  outcomes: readonly AiEvaluationCaseOutcome[];
  key: (outcome: AiEvaluationCaseOutcome) => string;
}): Readonly<Record<string, AiEvaluationScore>> {
  const groups = new Map<string, AiEvaluationCaseOutcome[]>();
  for (const outcome of outcomes) {
    const groupKey = key(outcome);
    groups.set(groupKey, [...(groups.get(groupKey) ?? []), outcome]);
  }
  const scored: Record<string, AiEvaluationScore> = {};
  for (const groupKey of [...groups.keys()].sort()) {
    scored[groupKey] = scoreOutcomes(groups.get(groupKey) ?? []);
  }
  return scored;
}

function totalCost(
  outcomes: readonly AiEvaluationCaseOutcome[],
): AiEvaluationCost {
  let costUsd = 0;
  let unknownPricing = false;
  let inputTokens = 0;
  let outputTokens = 0;
  let latencyMs = 0;
  for (const outcome of outcomes) {
    latencyMs += outcome.latencyMs;
    if (outcome.costUsd === null && outcome.inputTokens !== undefined) {
      unknownPricing = true;
    }
    costUsd += outcome.costUsd ?? 0;
    inputTokens += outcome.inputTokens ?? 0;
    outputTokens += outcome.outputTokens ?? 0;
  }
  return {
    calls: outcomes.reduce((calls, outcome) => calls + outcome.rounds, 0),
    inputTokens,
    outputTokens,
    costUsd: Number(costUsd.toFixed(6)),
    unknownPricing,
    latencyMs,
  };
}

/** Arma el informe que se guarda y se compara entre ejecuciones. */
export function buildEvaluationReport({
  outcomes,
  datasetVersion,
  generatedAt,
  task,
  requestedProvider,
  requestedModel,
}: {
  outcomes: readonly AiEvaluationCaseOutcome[];
  datasetVersion: string;
  generatedAt: string;
  task: string;
  requestedProvider: string | null;
  requestedModel: string | null;
}): AiEvaluationReport {
  return {
    datasetVersion,
    generatedAt,
    task,
    requestedProvider,
    requestedModel,
    totals: scoreOutcomes(outcomes),
    byModule: groupOutcomes({
      outcomes,
      key: (outcome) => outcome.moduleSlug,
    }),
    byModel: groupOutcomes({
      outcomes,
      key: (outcome) => outcome.model ?? 'sin modelo',
    }),
    byIntent: groupOutcomes({
      outcomes,
      key: (outcome) => outcome.intent,
    }),
    byWording: groupOutcomes({
      outcomes,
      key: (outcome) => outcome.wording,
    }),
    cost: totalCost(outcomes),
    outcomes,
  };
}

export type AiEvaluationComparisonRow = {
  model: string;
  baseToolAccuracy: number | null;
  candidateToolAccuracy: number | null;
  baseArgsAccuracy: number | null;
  candidateArgsAccuracy: number | null;
};

/** Compara dos informes por modelo: es lo que responde «¿mejoró o empeoró?». */
export function compareEvaluationReports({
  base,
  candidate,
}: {
  base: AiEvaluationReport;
  candidate: AiEvaluationReport;
}): readonly AiEvaluationComparisonRow[] {
  const models = [
    ...new Set([
      ...Object.keys(base.byModel),
      ...Object.keys(candidate.byModel),
    ]),
  ].sort();
  return models.map((model) => ({
    model,
    baseToolAccuracy: base.byModel[model]?.toolAccuracy ?? null,
    candidateToolAccuracy: candidate.byModel[model]?.toolAccuracy ?? null,
    baseArgsAccuracy: base.byModel[model]?.argsAccuracy ?? null,
    candidateArgsAccuracy: candidate.byModel[model]?.argsAccuracy ?? null,
  }));
}
