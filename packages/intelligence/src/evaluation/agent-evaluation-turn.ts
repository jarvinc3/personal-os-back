import type {
  AiCapabilityDescriptor,
  AiConversationCompletion,
  AiConversationMessage,
  AiToolCall,
  AiToolSpec,
  JsonObject,
} from '@personal-os/contracts';
import { AI_QUESTION_TOOL } from '../conversations/application/ai-question-rules';
import {
  AI_EVALUATION_INTENT,
  type AiEvaluationCase,
} from './agent-evaluation-case';
import type { AiEvaluationCall } from './agent-evaluation-report';
import type { EvaluationPromptBuilder } from './agent-evaluation-prompt';

/** Mismo tope de rondas que el turno del chat: cuatro llamadas al modelo. */
export const MAX_EVALUATION_ROUNDS = 4;

/** Lo que la evaluación necesita del proveedor: sin telemetría ni base. */
export type AiEvaluationCompletion = AiConversationCompletion & {
  usage?: { inputTokens?: number; outputTokens?: number };
};

export type EvaluationInference = (request: {
  messages: readonly AiConversationMessage[];
  tools: readonly AiToolSpec[];
}) => Promise<AiEvaluationCompletion>;

/** Datos de lectura del escenario, por nombre de capacidad. */
export type EvaluationReadResults = Readonly<
  Record<string, (args: JsonObject) => JsonObject>
>;

export type EvaluationTurnInput = {
  buildPrompt: EvaluationPromptBuilder;
  infer: EvaluationInference;
  readResults: EvaluationReadResults;
};

export type EvaluationTurnResult = {
  calls: readonly AiEvaluationCall[];
  graded: AiEvaluationCall | null;
  rounds: number;
  provider: string | null;
  model: string | null;
  usage?: { inputTokens?: number; outputTokens?: number };
};

/**
 * Qué hacer con una llamada del turno: calificarla y cerrar, servirla con los
 * datos del escenario, o ninguna de las dos cosas.
 */
const CALL_ACTION = {
  GRADE: 'GRADE',
  SERVE: 'SERVE',
} as const;
type CallAction = (typeof CALL_ACTION)[keyof typeof CALL_ACTION];

/**
 * Una pregunta y una escritura cierran el turno: la escritura queda como
 * propuesta y la evaluación nunca la aplica. Una lectura que el caso no pedía
 * se sirve para que el agente pueda llegar a la herramienta decisiva.
 */
function callAction({
  testCase,
  call,
  writeToolNames,
}: {
  testCase: AiEvaluationCase;
  call: AiToolCall;
  writeToolNames: ReadonlySet<string>;
}): CallAction {
  const endsTheTurn =
    call.name === AI_QUESTION_TOOL.name ||
    writeToolNames.has(call.name) ||
    testCase.intent === AI_EVALUATION_INTENT.NO_TOOL;
  if (endsTheTurn || call.name === testCase.expectedTool) {
    return CALL_ACTION.GRADE;
  }
  return CALL_ACTION.SERVE;
}

function assistantToolCallMessage({
  completion,
}: {
  completion: AiEvaluationCompletion;
}): AiConversationMessage {
  return {
    role: 'assistant',
    content: completion.content,
    toolCalls: completion.toolCalls,
  };
}

/** El resultado de una lectura, con la forma que ya ve el modelo en el chat. */
function toolReplyMessage({
  call,
  readData,
}: {
  call: AiToolCall;
  readData: JsonObject;
}): AiConversationMessage {
  return {
    role: 'tool',
    toolCallId: call.id,
    name: call.name,
    content: JSON.stringify({ ok: true, data: readData }),
  };
}

function scenarioReadResult({
  testCase,
  call,
  readResults,
}: {
  testCase: AiEvaluationCase;
  call: AiToolCall;
  readResults: EvaluationReadResults;
}): JsonObject {
  const readFor = readResults[call.name];
  if (!readFor) {
    throw new Error(
      `Evaluation case ${testCase.id} reads ${call.name} without a scenario result`,
    );
  }
  return readFor(call.arguments);
}

/**
 * Corre un turno contra el modelo: sirve los datos de lectura del escenario y
 * se detiene en la llamada decisiva, que es la que se califica después.
 */
export async function runEvaluationTurn({
  testCase,
  descriptors,
  toolSpecs,
  input,
}: {
  testCase: AiEvaluationCase;
  descriptors: readonly AiCapabilityDescriptor[];
  toolSpecs: readonly AiToolSpec[];
  input: EvaluationTurnInput;
}): Promise<EvaluationTurnResult> {
  const messages: AiConversationMessage[] = [
    ...(await input.buildPrompt({ descriptors, prompt: testCase.prompt })),
  ];
  const writeToolNames = new Set(
    descriptors
      .filter((descriptor) => descriptor.effect === 'WRITE')
      .map((descriptor) => descriptor.id),
  );
  const calls: AiEvaluationCall[] = [];
  let graded: AiEvaluationCall | null = null;
  let rounds = 0;
  let provider: string | null = null;
  let model: string | null = null;
  let usage: EvaluationTurnResult['usage'];

  while (rounds < MAX_EVALUATION_ROUNDS) {
    rounds += 1;
    const completion = await input.infer({ messages, tools: toolSpecs });
    provider ??= completion.provider;
    model ??= completion.model;
    usage ??= completion.usage;
    if (completion.toolCalls.length === 0) {
      break;
    }
    messages.push(assistantToolCallMessage({ completion }));
    let turnClosed = false;
    for (const call of completion.toolCalls) {
      calls.push({ name: call.name, arguments: call.arguments });
      if (
        callAction({ testCase, call, writeToolNames }) === CALL_ACTION.GRADE
      ) {
        graded = { name: call.name, arguments: call.arguments };
        turnClosed = true;
        break;
      }
      messages.push(
        toolReplyMessage({
          call,
          readData: scenarioReadResult({
            testCase,
            call,
            readResults: input.readResults,
          }),
        }),
      );
    }
    if (turnClosed) {
      break;
    }
  }

  // La herramienta esperada nunca llegó: se califica la primera llamada que el
  // agente hizo, para que el informe muestre qué eligió en su lugar.
  return {
    calls,
    graded: graded ?? calls[0] ?? null,
    rounds,
    provider,
    model,
    usage,
  };
}
