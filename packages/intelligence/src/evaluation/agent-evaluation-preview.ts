import type {
  AiActionPreview,
  AiActionPreviewExample,
  JsonObject,
} from '@personal-os/contracts';
import type { AiEvaluationPreviewExpectation } from './agent-evaluation-case';

/** Cómo quedó la vista previa de la acción frente a la que declara el caso. */
export const AI_EVALUATION_PREVIEW_MATCH = {
  MATCH: 'MATCH',
  MISS: 'MISS',
  NOT_GRADED: 'NOT_GRADED',
} as const;
export type AiEvaluationPreviewMatch =
  (typeof AI_EVALUATION_PREVIEW_MATCH)[keyof typeof AI_EVALUATION_PREVIEW_MATCH];

/**
 * La vista previa de una capacidad tal como la calcula el back, con los datos
 * del escenario. La evaluación nunca escribe: solo lee lo que la tarjeta
 * mostraría antes de confirmar.
 */
export type EvaluationPreviewResults = Readonly<
  Record<string, (args: JsonObject) => Promise<AiActionPreview>>
>;

function sameText(left: string, right: string): boolean {
  return left.trim() === right.trim();
}

function sameExample({
  expected,
  actual,
}: {
  expected: AiActionPreviewExample;
  actual: AiActionPreviewExample;
}): boolean {
  return (
    sameText(expected.label, actual.label) &&
    sameText(expected.detail ?? '', actual.detail ?? '')
  );
}

/**
 * La tarjeta coincide cuando el total, el resumen y los ejemplos son los
 * mismos: el texto se compara sin espacios sobrantes y los ejemplos en orden,
 * porque la tarjeta los enseña así.
 */
export function previewsMatch({
  expected,
  actual,
}: {
  expected: AiEvaluationPreviewExpectation;
  actual: AiActionPreview;
}): boolean {
  if (expected.total !== actual.total) {
    return false;
  }
  if (!sameText(expected.summary, actual.summary)) {
    return false;
  }
  const expectedExamples = expected.examples ?? [];
  if (expectedExamples.length !== actual.examples.length) {
    return false;
  }
  return expectedExamples.every((example, index) =>
    sameExample({ expected: example, actual: actual.examples[index] }),
  );
}

/** Un caso sin vista previa declarada, o con otra herramienta, no se califica. */
export function classifyPreviewMatch({
  expected,
  actual,
}: {
  expected: AiEvaluationPreviewExpectation | undefined;
  actual: AiActionPreview | null;
}): AiEvaluationPreviewMatch {
  if (!expected || !actual) {
    return AI_EVALUATION_PREVIEW_MATCH.NOT_GRADED;
  }
  return previewsMatch({ expected, actual })
    ? AI_EVALUATION_PREVIEW_MATCH.MATCH
    : AI_EVALUATION_PREVIEW_MATCH.MISS;
}
