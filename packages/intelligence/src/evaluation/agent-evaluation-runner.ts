import type {
  AiActionPreview,
  AiCapabilityDescriptor,
  AiToolSpec,
} from '@personal-os/contracts';
import { resolveToolScope } from '../capabilities/ai-tool-scope';
import { AI_QUESTION_TOOL } from '../conversations/application/ai-question-rules';
import { inferenceCostUsd } from '../inference/inference-pricing';
import type { AiEvaluationCase } from './agent-evaluation-case';
import {
  AI_EVALUATION_TOOL_MATCH,
  classifyArgsMatch,
  classifyToolMatch,
  type AiEvaluationToolMatch,
} from './agent-evaluation-matcher';
import {
  AI_EVALUATION_PREVIEW_MATCH,
  classifyPreviewMatch,
  type AiEvaluationPreviewMatch,
  type EvaluationPreviewResults,
} from './agent-evaluation-preview';
import type {
  AiEvaluationCall,
  AiEvaluationCaseOutcome,
} from './agent-evaluation-report';
import type { EvaluationPromptBuilder } from './agent-evaluation-prompt';
import { toEvaluationToolSpec } from './agent-evaluation-toolset';
import {
  runEvaluationTurn,
  type EvaluationInference,
  type EvaluationReadResults,
  type EvaluationTurnResult,
} from './agent-evaluation-turn';

const MAX_ERROR_LENGTH = 200;

export type RunAgentEvaluationInput = {
  cases: readonly AiEvaluationCase[];
  /** Todas las capacidades registradas, de todos los módulos. */
  capabilities: readonly AiCapabilityDescriptor[];
  /** Módulos activos del usuario de evaluación. */
  enabledModuleSlugs: readonly string[] | null;
  buildPrompt: EvaluationPromptBuilder;
  infer: EvaluationInference;
  readResults: EvaluationReadResults;
  /**
   * La vista previa de cada acción con tarjeta, calculada por el back con los
   * datos del escenario. Sin esto, los casos que la piden no se califican.
   */
  previews?: EvaluationPreviewResults;
  /** Pausa entre casos para no chocar con el límite de llamadas por minuto. */
  pauseMs?: number;
  wait?: (milliseconds: number) => Promise<void>;
  now?: () => number;
};

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, MAX_ERROR_LENGTH);
}

/**
 * Un caso cuya herramienta esperada no está registrada se salta: cobrar una
 * llamada para confirmar que la herramienta no existe no mide nada. El informe
 * lo cuenta aparte para que una capacidad nueva se note al agregarla.
 */
function expectedToolUnavailable({
  testCase,
  toolSpecs,
}: {
  testCase: AiEvaluationCase;
  toolSpecs: readonly AiToolSpec[];
}): boolean {
  if (testCase.expectedTool === null) {
    return false;
  }
  return !toolSpecs.some((tool) => tool.name === testCase.expectedTool);
}

/** Herramientas del turno: el alcance real del chat más `ask_user`. */
function toolsForCase({
  testCase,
  capabilities,
  enabledModuleSlugs,
}: {
  testCase: AiEvaluationCase;
  capabilities: readonly AiCapabilityDescriptor[];
  enabledModuleSlugs: readonly string[] | null;
}): {
  descriptors: readonly AiCapabilityDescriptor[];
  toolSpecs: AiToolSpec[];
} {
  const scope = resolveToolScope({
    capabilities,
    viewModuleSlug: testCase.moduleSlug,
    enabledModuleSlugs,
    writesAllowed: true,
  });
  return {
    descriptors: scope.descriptors,
    toolSpecs: [
      ...scope.descriptors.map((descriptor) =>
        toEvaluationToolSpec({ descriptor }),
      ),
      AI_QUESTION_TOOL,
    ],
  };
}

/** Lo que comparten todos los desenlaces: el caso y lo que se esperaba de él. */
function outcomeIdentity({ testCase }: { testCase: AiEvaluationCase }) {
  return {
    id: testCase.id,
    moduleSlug: testCase.moduleSlug,
    lot: testCase.lot,
    intent: testCase.intent,
    wording: testCase.wording,
    prompt: testCase.prompt,
    expectedTool: testCase.expectedTool,
    ...(testCase.expectedArgs ? { expectedArgs: testCase.expectedArgs } : {}),
    ...(testCase.expectedPreview
      ? { expectedPreview: testCase.expectedPreview }
      : {}),
  };
}

/** Por qué un caso no llegó a calificar una llamada. */
const EMPTY_TURN_REASON = {
  TOOL_UNAVAILABLE: 'TOOL_UNAVAILABLE',
  PROVIDER_FAILURE: 'PROVIDER_FAILURE',
} as const;

/** Un turno sin llamada: la herramienta no existe, o el proveedor falló. */
type EmptyTurn =
  | { reason: typeof EMPTY_TURN_REASON.TOOL_UNAVAILABLE }
  | { reason: typeof EMPTY_TURN_REASON.PROVIDER_FAILURE; failure: unknown };

/**
 * Un caso sin llamada decisiva. El motivo sin herramienta no cuesta nada y no
 * cuenta contra la precisión; el fallo del proveedor sí queda como fallo.
 */
function emptyTurnOutcome({
  testCase,
  emptyTurn,
  latencyMs,
}: {
  testCase: AiEvaluationCase;
  emptyTurn: EmptyTurn;
  latencyMs: number;
}): AiEvaluationCaseOutcome {
  const toolMatch = classifyToolMatch({ testCase, actualTool: null });
  const skipped = emptyTurn.reason === EMPTY_TURN_REASON.TOOL_UNAVAILABLE;
  return {
    ...outcomeIdentity({ testCase }),
    actualTool: null,
    actualArgs: null,
    calls: [],
    toolMatch,
    argsMatch: classifyArgsMatch({ testCase, toolMatch, actualArgs: null }),
    actualPreview: null,
    previewMatch: AI_EVALUATION_PREVIEW_MATCH.NOT_GRADED,
    previewError: null,
    toolUnavailable: skipped,
    error:
      emptyTurn.reason === EMPTY_TURN_REASON.PROVIDER_FAILURE
        ? errorMessage(emptyTurn.failure)
        : null,
    model: null,
    provider: null,
    rounds: 0,
    latencyMs,
    costUsd: skipped ? 0 : null,
  };
}

/** El turno terminó: la llamada decisiva y su calificación. */
function completedOutcome({
  testCase,
  turn,
  latencyMs,
  preview,
}: {
  testCase: AiEvaluationCase;
  turn: EvaluationTurnResult;
  latencyMs: number;
  preview: { actualPreview: AiActionPreview | null } & {
    previewMatch: AiEvaluationPreviewMatch;
    previewError: string | null;
  };
}): AiEvaluationCaseOutcome {
  const actualTool = turn.graded?.name ?? null;
  const actualArgs = turn.graded?.arguments ?? null;
  const toolMatch = classifyToolMatch({ testCase, actualTool });
  return {
    ...outcomeIdentity({ testCase }),
    actualTool,
    actualArgs,
    calls: turn.calls,
    toolMatch,
    argsMatch: classifyArgsMatch({ testCase, toolMatch, actualArgs }),
    ...preview,
    toolUnavailable: false,
    error: null,
    model: turn.model,
    provider: turn.provider,
    rounds: turn.rounds,
    latencyMs,
    inputTokens: turn.usage?.inputTokens,
    outputTokens: turn.usage?.outputTokens,
    costUsd: turn.model
      ? inferenceCostUsd({
          model: turn.model,
          inputTokens: turn.usage?.inputTokens,
          outputTokens: turn.usage?.outputTokens,
        })
      : null,
  };
}

/**
 * La vista previa de la llamada calificada, calculada por el back. Un caso sin
 * vista previa declarada, o con otra herramienta, no se califica: el fallo de
 * herramienta ya está contado y no se cuenta dos veces.
 */
async function gradedPreview({
  testCase,
  graded,
  previews,
  toolMatch,
}: {
  testCase: AiEvaluationCase;
  graded: AiEvaluationCall | null;
  previews: EvaluationPreviewResults | undefined;
  toolMatch: AiEvaluationToolMatch;
}): Promise<
  { actualPreview: AiActionPreview | null } & {
    previewMatch: AiEvaluationPreviewMatch;
    previewError: string | null;
  }
> {
  const notGraded = {
    actualPreview: null,
    previewMatch: AI_EVALUATION_PREVIEW_MATCH.NOT_GRADED,
    previewError: null,
  };
  if (!testCase.expectedPreview || !graded) {
    return notGraded;
  }
  if (toolMatch !== AI_EVALUATION_TOOL_MATCH.MATCH) {
    return notGraded;
  }
  const previewFor = previews?.[graded.name];
  if (!previewFor) {
    return {
      ...notGraded,
      previewMatch: AI_EVALUATION_PREVIEW_MATCH.MISS,
      previewError: `el back no declara vista previa para ${graded.name}`,
    };
  }
  try {
    const actualPreview = await previewFor(graded.arguments);
    return {
      actualPreview,
      previewMatch: classifyPreviewMatch({
        expected: testCase.expectedPreview,
        actual: actualPreview,
      }),
      previewError: null,
    };
  } catch (error) {
    return {
      ...notGraded,
      previewMatch: AI_EVALUATION_PREVIEW_MATCH.MISS,
      previewError: errorMessage(error),
    };
  }
}

async function evaluateCase({
  testCase,
  input,
  startedAt,
}: {
  testCase: AiEvaluationCase;
  input: RunAgentEvaluationInput;
  startedAt: number;
}): Promise<AiEvaluationCaseOutcome> {
  const now = input.now ?? Date.now;
  const { descriptors, toolSpecs } = toolsForCase({
    testCase,
    capabilities: input.capabilities,
    enabledModuleSlugs: input.enabledModuleSlugs,
  });
  if (expectedToolUnavailable({ testCase, toolSpecs })) {
    return emptyTurnOutcome({
      testCase,
      emptyTurn: { reason: EMPTY_TURN_REASON.TOOL_UNAVAILABLE },
      latencyMs: 0,
    });
  }

  try {
    const turn = await runEvaluationTurn({
      testCase,
      descriptors,
      toolSpecs,
      input,
    });
    const preview = await gradedPreview({
      testCase,
      graded: turn.graded,
      previews: input.previews,
      toolMatch: classifyToolMatch({
        testCase,
        actualTool: turn.graded?.name ?? null,
      }),
    });
    return completedOutcome({
      testCase,
      turn,
      latencyMs: now() - startedAt,
      preview,
    });
  } catch (error) {
    return emptyTurnOutcome({
      testCase,
      emptyTurn: { reason: EMPTY_TURN_REASON.PROVIDER_FAILURE, failure: error },
      latencyMs: now() - startedAt,
    });
  }
}

/**
 * Corre el conjunto y devuelve el resultado de cada caso. Un fallo del proveedor
 * queda anotado en su caso: una noche con un modelo caído no pierde el informe
 * de los otros cincuenta.
 */
export async function runAgentEvaluation(
  input: RunAgentEvaluationInput,
): Promise<readonly AiEvaluationCaseOutcome[]> {
  const now = input.now ?? Date.now;
  const wait =
    input.wait ??
    ((milliseconds: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, milliseconds);
      }));
  const pauseMs = input.pauseMs ?? 0;
  const outcomes: AiEvaluationCaseOutcome[] = [];
  for (const [index, testCase] of input.cases.entries()) {
    if (index > 0 && pauseMs > 0) {
      await wait(pauseMs);
    }
    outcomes.push(await evaluateCase({ testCase, input, startedAt: now() }));
  }
  return outcomes;
}
