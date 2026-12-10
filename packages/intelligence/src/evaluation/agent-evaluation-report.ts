import type { AiActionPreview, JsonObject } from '@personal-os/contracts';
import type {
  AiEvaluationIntent,
  AiEvaluationLot,
  AiEvaluationPreviewExpectation,
  AiEvaluationWording,
} from './agent-evaluation-case';
import {
  AI_EVALUATION_ARGS_MATCH,
  AI_EVALUATION_TOOL_MATCH,
  type AiEvaluationArgsMatch,
  type AiEvaluationToolMatch,
} from './agent-evaluation-matcher';
import {
  AI_EVALUATION_PREVIEW_MATCH,
  type AiEvaluationPreviewMatch,
} from './agent-evaluation-preview';

/** Una llamada al modelo que la evaluación observó, sin ejecutarla. */
export type AiEvaluationCall = {
  name: string;
  arguments: JsonObject;
};

/** Lo que pasó con un caso: la decisión del agente y su calificación. */
export type AiEvaluationCaseOutcome = {
  id: string;
  moduleSlug: string;
  lot: AiEvaluationLot;
  intent: AiEvaluationIntent;
  wording: AiEvaluationWording;
  prompt: string;
  expectedTool: string | null;
  actualTool: string | null;
  toolMatch: AiEvaluationToolMatch;
  expectedArgs?: JsonObject;
  actualArgs: JsonObject | null;
  argsMatch: AiEvaluationArgsMatch;
  /** La tarjeta que el back debía enseñar y la que enseñó, si el caso la pide. */
  expectedPreview?: AiEvaluationPreviewExpectation;
  actualPreview: AiActionPreview | null;
  previewMatch: AiEvaluationPreviewMatch;
  /** Por qué la vista previa no se pudo calcular; sin esto, `null`. */
  previewError: string | null;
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
  /** Solo el lote 5 declara vista previa; en el resto queda en cero. */
  previewEvaluated: number;
  previewCorrect: number;
  previewAccuracy: number | null;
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
  /** Precisión por lote de paridad: el corte que dice qué se rompió. */
  byLot: Readonly<Record<string, AiEvaluationScore>>;
  byModule: Readonly<Record<string, AiEvaluationScore>>;
  byModel: Readonly<Record<string, AiEvaluationScore>>;
  byIntent: Readonly<Record<string, AiEvaluationScore>>;
  byWording: Readonly<Record<string, AiEvaluationScore>>;
  cost: AiEvaluationCost;
  /** Capacidades registradas que ningún caso pide. */
  uncoveredTools: readonly string[];
  outcomes: readonly AiEvaluationCaseOutcome[];
};

function ratio({ correct, total }: { correct: number; total: number }) {
  if (total === 0) {
    return null;
  }
  return Number((correct / total).toFixed(4));
}

/** Un caso no cuenta cuando su herramienta esperada no se ofreció al modelo. */
/** La precisión de una dimensión: lo que contó, lo que acertó y su proporción. */
type DimensionScore = {
  evaluated: number;
  correct: number;
  accuracy: number | null;
};

/**
 * Una dimensión califica solo los casos que declaran algo que comparar: los
 * argumentos de una alternativa aceptada, o la vista previa de un caso sin
 * tarjeta, no se puntúan.
 */
function scoreDimension({
  outcomes,
  isCorrect,
  isGraded,
}: {
  outcomes: readonly AiEvaluationCaseOutcome[];
  isCorrect: (outcome: AiEvaluationCaseOutcome) => boolean;
  isGraded?: (outcome: AiEvaluationCaseOutcome) => boolean;
}): DimensionScore {
  const graded = isGraded ? outcomes.filter(isGraded) : [...outcomes];
  const correct = graded.filter(isCorrect).length;
  return {
    evaluated: graded.length,
    correct,
    accuracy: ratio({ correct, total: graded.length }),
  };
}

export function scoreOutcomes(
  outcomes: readonly AiEvaluationCaseOutcome[],
): AiEvaluationScore {
  const evaluated = outcomes.filter((outcome) => !outcome.toolUnavailable);
  const tool = scoreDimension({
    outcomes: evaluated,
    isCorrect: (outcome) => outcome.toolMatch !== AI_EVALUATION_TOOL_MATCH.MISS,
  });
  const args = scoreDimension({
    outcomes: evaluated,
    isGraded: (outcome) =>
      outcome.argsMatch !== AI_EVALUATION_ARGS_MATCH.NOT_GRADED,
    isCorrect: (outcome) =>
      outcome.argsMatch === AI_EVALUATION_ARGS_MATCH.MATCH,
  });
  const preview = scoreDimension({
    outcomes: evaluated,
    isGraded: (outcome) =>
      outcome.previewMatch !== AI_EVALUATION_PREVIEW_MATCH.NOT_GRADED,
    isCorrect: (outcome) =>
      outcome.previewMatch === AI_EVALUATION_PREVIEW_MATCH.MATCH,
  });
  return {
    cases: outcomes.length,
    evaluated: tool.evaluated,
    toolCorrect: tool.correct,
    toolAccuracy: tool.accuracy,
    argsEvaluated: args.evaluated,
    argsCorrect: args.correct,
    argsAccuracy: args.accuracy,
    previewEvaluated: preview.evaluated,
    previewCorrect: preview.correct,
    previewAccuracy: preview.accuracy,
    toolUnavailable: outcomes.length - tool.evaluated,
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
  registeredTools = [],
}: {
  outcomes: readonly AiEvaluationCaseOutcome[];
  datasetVersion: string;
  generatedAt: string;
  task: string;
  requestedProvider: string | null;
  requestedModel: string | null;
  /** Todas las capacidades registradas, para señalar las que ningún caso mide. */
  registeredTools?: readonly string[];
}): AiEvaluationReport {
  const measuredTools = new Set(
    outcomes.flatMap((outcome) => outcome.expectedTool ?? []),
  );
  return {
    datasetVersion,
    generatedAt,
    task,
    requestedProvider,
    requestedModel,
    totals: scoreOutcomes(outcomes),
    byLot: groupOutcomes({
      outcomes,
      key: (outcome) => String(outcome.lot),
    }),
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
    uncoveredTools: [...new Set(registeredTools)]
      .filter((toolId) => !measuredTools.has(toolId))
      .sort(),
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
