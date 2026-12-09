import type {
  AiCapabilityDescriptor,
  AiToolSpec,
} from '@personal-os/contracts';
import { resolveToolScope } from '../capabilities/ai-tool-scope';
import { AI_QUESTION_TOOL } from '../conversations/application/ai-question-rules';
import { inferenceCostUsd } from '../inference/inference-pricing';
import type { AiEvaluationCase } from './agent-evaluation-case';
import {
  classifyArgsMatch,
  classifyToolMatch,
} from './agent-evaluation-matcher';
import type { AiEvaluationCaseOutcome } from './agent-evaluation-report';
import type { EvaluationPromptBuilder } from './agent-evaluation-prompt';
import { toEvaluationToolSpec } from './agent-evaluation-toolset';
import {
  MAX_EVALUATION_ROUNDS,
  runEvaluationTurn,
  type EvaluationInference,
  type EvaluationReadResults,
  type EvaluationTurnResult,
} from './agent-evaluation-turn';

export { MAX_EVALUATION_ROUNDS, runEvaluationTurn };
export type {
  AiEvaluationCompletion,
  EvaluationInference,
  EvaluationReadResults,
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
    intent: testCase.intent,
    wording: testCase.wording,
    prompt: testCase.prompt,
    expectedTool: testCase.expectedTool,
    ...(testCase.expectedArgs ? { expectedArgs: testCase.expectedArgs } : {}),
  };
}

/** Un caso sin herramienta disponible no se llama: se informa y se sigue. */
function unavailableOutcome({
  testCase,
}: {
  testCase: AiEvaluationCase;
}): AiEvaluationCaseOutcome {
  const toolMatch = classifyToolMatch({ testCase, actualTool: null });
  return {
    ...outcomeIdentity({ testCase }),
    actualTool: null,
    actualArgs: null,
    calls: [],
    toolMatch,
    argsMatch: classifyArgsMatch({
      testCase,
      toolMatch,
      actualArgs: null,
    }),
    toolUnavailable: true,
    error: null,
    model: null,
    provider: null,
    rounds: 0,
    latencyMs: 0,
    costUsd: 0,
  };
}

/** El turno no terminó: queda el motivo, y el caso cuenta como fallo. */
function failedOutcome({
  testCase,
  error,
  latencyMs,
}: {
  testCase: AiEvaluationCase;
  error: unknown;
  latencyMs: number;
}): AiEvaluationCaseOutcome {
  const toolMatch = classifyToolMatch({ testCase, actualTool: null });
  return {
    ...outcomeIdentity({ testCase }),
    actualTool: null,
    actualArgs: null,
    calls: [],
    toolMatch,
    argsMatch: classifyArgsMatch({
      testCase,
      toolMatch,
      actualArgs: null,
    }),
    toolUnavailable: false,
    error: errorMessage(error),
    model: null,
    provider: null,
    rounds: 0,
    latencyMs,
    costUsd: null,
  };
}

/** El turno terminó: la llamada decisiva y su calificación. */
function completedOutcome({
  testCase,
  turn,
  latencyMs,
}: {
  testCase: AiEvaluationCase;
  turn: EvaluationTurnResult;
  latencyMs: number;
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
    return unavailableOutcome({ testCase });
  }

  try {
    const turn = await runEvaluationTurn({
      testCase,
      descriptors,
      toolSpecs,
      input,
    });
    return completedOutcome({ testCase, turn, latencyMs: now() - startedAt });
  } catch (error) {
    return failedOutcome({ testCase, error, latencyMs: now() - startedAt });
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
