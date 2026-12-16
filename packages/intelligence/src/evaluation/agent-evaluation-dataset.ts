import { DESTRUCTIVE_EVALUATION_CASES } from './agent-evaluation-cases-lot-5';
import {
  AGENT_COVERAGE_4_EVALUATION_CASES,
  COVERAGE_EVALUATION_CASES,
  CREATE_EDIT_EVALUATION_CASES,
} from './agent-evaluation-cases-lot-6';
import { EMAIL_EVALUATION_CASES } from './agent-evaluation-cases-lot-7';
import { INTELLIGENCE_EVALUATION_CASES } from './agent-evaluation-cases-lot-8';
import { FINANCE_EVALUATION_CASES } from './agent-evaluation-cases-finance';
import { PLANNING_EVALUATION_CASES } from './agent-evaluation-cases-lot-2';
import { SETTINGS_EVALUATION_CASES } from './agent-evaluation-cases-lot-4';
import { SUBSCRIPTION_EVALUATION_CASES } from './agent-evaluation-cases-lot-3';
import {
  AI_EVALUATION_INTENT,
  AI_EVALUATION_LOT,
  AI_EVALUATION_QUESTION_TOOL_ID,
  type AiEvaluationCase,
  type AiEvaluationCaseInput,
  type AiEvaluationLot,
  type AiEvaluationPreviewExpectation,
} from './agent-evaluation-case';
import { DESTRUCTIVE_EVALUATION_PREVIEWS } from './agent-evaluation-lot-5-previews';

/** Versión del conjunto: cambia cuando se agregan o corrigen pedidos. */
export const AI_EVALUATION_DATASET_VERSION = 'ai-eval-es-v5';

/** Un lote de paridad con los pedidos que lo cubren. */
export type AiEvaluationCaseGroup = {
  lot: AiEvaluationLot;
  cases: readonly AiEvaluationCaseInput[];
};

/**
 * Los lotes en el orden del informe. Cada caso hereda el lote del grupo, así que
 * agregar uno no puede olvidarse de declararlo.
 */
export const AI_EVALUATION_CASE_GROUPS: readonly AiEvaluationCaseGroup[] = [
  { lot: AI_EVALUATION_LOT.ONE, cases: FINANCE_EVALUATION_CASES },
  { lot: AI_EVALUATION_LOT.TWO, cases: PLANNING_EVALUATION_CASES },
  { lot: AI_EVALUATION_LOT.THREE, cases: SUBSCRIPTION_EVALUATION_CASES },
  { lot: AI_EVALUATION_LOT.FOUR, cases: SETTINGS_EVALUATION_CASES },
  { lot: AI_EVALUATION_LOT.FIVE, cases: DESTRUCTIVE_EVALUATION_CASES },
  {
    lot: AI_EVALUATION_LOT.SIX,
    cases: [
      ...CREATE_EDIT_EVALUATION_CASES,
      ...COVERAGE_EVALUATION_CASES,
      ...AGENT_COVERAGE_4_EVALUATION_CASES,
    ],
  },
  { lot: AI_EVALUATION_LOT.SEVEN, cases: EMAIL_EVALUATION_CASES },
  { lot: AI_EVALUATION_LOT.EIGHT, cases: INTELLIGENCE_EVALUATION_CASES },
];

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
  const { id, intent, expectedTool, acceptableTools, expectedPreview } =
    evaluationCase;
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
  if (expectedPreview && intent !== AI_EVALUATION_INTENT.WRITE) {
    throw new Error(
      `Evaluation case ${id} expects a preview of a non-write action`,
    );
  }
  if (expectedPreview && expectedTool === null) {
    throw new Error(
      `Evaluation case ${id} expects a preview without a tool to show it`,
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
 * arranque del ejecutor y no una ejecución a la mitad. La vista previa esperada
 * se guarda por id de caso y se pega aquí, para que el texto viva en un solo
 * lugar y se pueda regenerar sin tocar cada pedido.
 */
export function buildEvaluationSuite({
  groups,
  previews = {},
}: {
  groups: readonly AiEvaluationCaseGroup[];
  previews?: Readonly<Record<string, AiEvaluationPreviewExpectation>>;
}): readonly AiEvaluationCase[] {
  const cases = groups.flatMap((group) =>
    group.cases.map((evaluationCase) => ({
      ...evaluationCase,
      lot: group.lot,
      ...(previews[evaluationCase.id]
        ? { expectedPreview: previews[evaluationCase.id] }
        : {}),
    })),
  );
  for (const evaluationCase of cases) {
    assertCaseComplete(evaluationCase);
    assertCaseCoherent(evaluationCase);
  }
  assertUniqueIds(cases);
  return cases;
}

export const AI_EVALUATION_SUITE: readonly AiEvaluationCase[] =
  buildEvaluationSuite({
    groups: AI_EVALUATION_CASE_GROUPS,
    previews: DESTRUCTIVE_EVALUATION_PREVIEWS,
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
