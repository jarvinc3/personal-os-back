import { FINANCE_EVALUATION_CASES } from './agent-evaluation-cases-finance';
import {
  AI_EVALUATION_INTENT,
  AI_EVALUATION_QUESTION_TOOL_ID,
  type AiEvaluationCase,
} from './agent-evaluation-case';

/** Versión del conjunto: cambia cuando se agregan o corrigen pedidos. */
export const AI_EVALUATION_DATASET_VERSION = 'ai-eval-es-v1';

/**
 * Un pedido sin herramienta esperada solo se entiende como «responde sin tocar
 * herramientas»; el resto de casos siempre declara cuál es la decisiva.
 */
function assertCaseComplete(evaluationCase: AiEvaluationCase): void {
  const { id, moduleSlug, prompt, expectedTool, expectedArgs } = evaluationCase;
  if (!id.trim() || !moduleSlug.trim() || !prompt.trim()) {
    throw new Error(`Evaluation case ${id || '<sin id>'} is incomplete`);
  }
  if (expectedTool !== null && !expectedTool.trim()) {
    throw new Error(`Evaluation case ${id} declares an empty tool`);
  }
  if (expectedTool === null && expectedArgs) {
    throw new Error(
      `Evaluation case ${id} expects arguments without a tool to receive them`,
    );
  }
}

/** Un caso se contradice cuando su tipo o sus alternativas no cierran. */
function assertCaseCoherent(evaluationCase: AiEvaluationCase): void {
  const { id, intent, expectedTool, acceptableTools } = evaluationCase;
  if (intent === AI_EVALUATION_INTENT.NO_TOOL && expectedTool !== null) {
    throw new Error(`Evaluation case ${id} is NO_TOOL but declares a tool`);
  }
  if (
    expectedTool === AI_EVALUATION_QUESTION_TOOL_ID &&
    acceptableTools?.includes(AI_EVALUATION_QUESTION_TOOL_ID)
  ) {
    throw new Error(
      `Evaluation case ${id} lists its expected tool as an alternative`,
    );
  }
}

/** Rechaza ids repetidos: el informe cita el id para señalar una regresión. */
function assertUniqueIds(cases: readonly AiEvaluationCase[]): void {
  const seen = new Set<string>();
  for (const evaluationCase of cases) {
    if (seen.has(evaluationCase.id)) {
      throw new Error(`Duplicated evaluation case ${evaluationCase.id}`);
    }
    seen.add(evaluationCase.id);
  }
}

/**
 * Conjunto completo, validado al construirlo. Un caso mal escrito rompe el
 * arranque del ejecutor y no una ejecución a la mitad.
 */
export function buildEvaluationSuite({
  cases,
}: {
  cases: readonly AiEvaluationCase[];
}): readonly AiEvaluationCase[] {
  const usable = cases.filter((evaluationCase) => {
    assertCaseComplete(evaluationCase);
    assertCaseCoherent(evaluationCase);
    return true;
  });
  assertUniqueIds(usable);
  return usable;
}

export const AI_EVALUATION_SUITE: readonly AiEvaluationCase[] =
  buildEvaluationSuite({
    cases: [...FINANCE_EVALUATION_CASES],
  });

/** Casos del módulo pedido; sin módulo, todos. */
export function evaluationCasesForModule({
  moduleSlug,
}: {
  moduleSlug?: string;
}): readonly AiEvaluationCase[] {
  if (!moduleSlug) {
    return AI_EVALUATION_SUITE;
  }
  return AI_EVALUATION_SUITE.filter(
    (evaluationCase) => evaluationCase.moduleSlug === moduleSlug,
  );
}
