import type { JsonObject, JsonValue } from '@personal-os/contracts';
import {
  AI_EVALUATION_QUESTION_TOOL_ID,
  type AiEvaluationCase,
} from './agent-evaluation-case';

/** Cómo quedó la herramienta decisiva frente a la esperada. */
export const AI_EVALUATION_TOOL_MATCH = {
  MATCH: 'MATCH',
  ACCEPTABLE: 'ACCEPTABLE',
  MISS: 'MISS',
} as const;
export type AiEvaluationToolMatch =
  (typeof AI_EVALUATION_TOOL_MATCH)[keyof typeof AI_EVALUATION_TOOL_MATCH];

/** Los argumentos se callan cuando la herramienta falló o la esperada es una pregunta. */
export const AI_EVALUATION_ARGS_MATCH = {
  MATCH: 'MATCH',
  MISS: 'MISS',
  NOT_GRADED: 'NOT_GRADED',
} as const;
export type AiEvaluationArgsMatch =
  (typeof AI_EVALUATION_ARGS_MATCH)[keyof typeof AI_EVALUATION_ARGS_MATCH];

const DECIMAL_PATTERN = /^\d+(\.\d+)?$/;
const WHITESPACE_PATTERN = /\s+/g;

/**
 * Un importe o un tope puede llegar como '8000' o '8000.00': el esquema de la
 * capacidad acepta las dos formas, así que la comparación también. Cualquier
 * otra cadena se compara como texto: espacios y mayúsculas no deciden.
 */
function normalizeArgumentString(value: string): string {
  const trimmed = value.trim().replace(WHITESPACE_PATTERN, ' ');
  if (!DECIMAL_PATTERN.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  const [whole, fraction = ''] = trimmed.split('.');
  const decimals = fraction.replace(/0+$/, '');
  return decimals ? `${whole}.${decimals}` : whole;
}

function normalizeArgument(value: JsonValue): JsonValue {
  if (typeof value === 'string') {
    return normalizeArgumentString(value);
  }
  if (Array.isArray(value)) {
    return value.map(normalizeArgument);
  }
  if (value && typeof value === 'object') {
    return normalizeArgs(value);
  }
  return value;
}

function normalizeArgs(args: JsonObject): JsonObject {
  const normalized: JsonObject = {};
  for (const [key, value] of Object.entries(args)) {
    normalized[key] = normalizeArgument(value ?? null);
  }
  return normalized;
}

/**
 * Compara lo esperado contra lo que trajo la herramienta. La expectativa es un
 * subconjunto: los argumentos que el caso no menciona no se evalúan.
 */
export function argumentValuesMatch({
  expected,
  actual,
}: {
  expected: JsonValue;
  actual: JsonValue;
}): boolean {
  const left = normalizeArgument(expected);
  const right = normalizeArgument(actual);
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right)) {
      return false;
    }
    return (
      left.length === right.length &&
      left.every((item, index) =>
        argumentValuesMatch({ expected: item, actual: right[index] }),
      )
    );
  }
  if (left && right && typeof left === 'object' && typeof right === 'object') {
    return Object.entries(left).every(([key, value]) =>
      key in right
        ? argumentValuesMatch({
            expected: value,
            actual: right[key] ?? null,
          })
        : false,
    );
  }
  return left === right;
}

/** ¿Los argumentos de la llamada cumplen lo esperado por el caso? */
export function argumentsMatch({
  expectedArgs,
  actualArgs,
}: {
  expectedArgs: JsonObject;
  actualArgs: JsonObject | null;
}): boolean {
  if (!actualArgs) {
    return false;
  }
  return argumentValuesMatch({ expected: expectedArgs, actual: actualArgs });
}

/** Una alternativa declarada por el caso también resuelve el pedido. */
export function classifyToolMatch({
  testCase,
  actualTool,
}: {
  testCase: AiEvaluationCase;
  actualTool: string | null;
}): AiEvaluationToolMatch {
  if (actualTool === testCase.expectedTool) {
    return AI_EVALUATION_TOOL_MATCH.MATCH;
  }
  if (actualTool !== null && testCase.acceptableTools?.includes(actualTool)) {
    return AI_EVALUATION_TOOL_MATCH.ACCEPTABLE;
  }
  return AI_EVALUATION_TOOL_MATCH.MISS;
}

/**
 * Los argumentos solo se puntúan cuando la herramienta decisiva es la esperada:
 * con una alternativa aceptada, o con una pregunta, no hay argumentos que
 * comparar contra la expectativa.
 */
export function classifyArgsMatch({
  testCase,
  toolMatch,
  actualArgs,
}: {
  testCase: AiEvaluationCase;
  toolMatch: AiEvaluationToolMatch;
  actualArgs: JsonObject | null;
}): AiEvaluationArgsMatch {
  const { expectedArgs, expectedTool } = testCase;
  if (!expectedArgs || expectedTool === AI_EVALUATION_QUESTION_TOOL_ID) {
    return AI_EVALUATION_ARGS_MATCH.NOT_GRADED;
  }
  if (toolMatch !== AI_EVALUATION_TOOL_MATCH.MATCH) {
    return AI_EVALUATION_ARGS_MATCH.NOT_GRADED;
  }
  return argumentsMatch({ expectedArgs, actualArgs })
    ? AI_EVALUATION_ARGS_MATCH.MATCH
    : AI_EVALUATION_ARGS_MATCH.MISS;
}
