import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
  RequestTimeoutException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { TimeoutError } from 'rxjs';
import {
  AI_DAILY_COST_LIMIT_CODE,
  aiDailyCostLimitMessage,
  isAiDailyCostLimitError,
} from '../../inference/application/ai-daily-cost-limit';

/**
 * Códigos del evento `error` del stream del agente. La web los usa para decidir
 * si ofrece reintentar y con qué mensaje; el detalle técnico queda en el log.
 */
export const CONVERSATION_STREAM_ERROR_CODE = {
  TURN_TIMEOUT: 'TURN_TIMEOUT',
  AI_DAILY_COST_LIMIT_REACHED: AI_DAILY_COST_LIMIT_CODE,
  PROVIDER_UNAVAILABLE: 'PROVIDER_UNAVAILABLE',
  CONVERSATION_NOT_FOUND: 'CONVERSATION_NOT_FOUND',
  QUESTION_UNAVAILABLE: 'QUESTION_UNAVAILABLE',
  INVALID_REQUEST: 'INVALID_REQUEST',
  INTERNAL: 'INTERNAL',
} as const;

export type ConversationStreamErrorCode =
  (typeof CONVERSATION_STREAM_ERROR_CODE)[keyof typeof CONVERSATION_STREAM_ERROR_CODE];

export type ConversationStreamError = {
  code: ConversationStreamErrorCode;
  message: string;
};

const STREAM_ERROR_MESSAGE = {
  AI_DAILY_COST_LIMIT_REACHED: aiDailyCostLimitMessage(),
  TURN_TIMEOUT:
    'La respuesta tardó demasiado. Tu mensaje quedó guardado: vuelve a intentarlo.',
  PROVIDER_UNAVAILABLE:
    'El agente no está disponible en este momento. Inténtalo de nuevo en unos minutos.',
  CONVERSATION_NOT_FOUND: 'Esta conversación ya no está disponible.',
  QUESTION_UNAVAILABLE:
    'Esa pregunta ya no se puede responder. Escribe el dato en un mensaje nuevo si lo necesitas.',
  INVALID_REQUEST:
    'No se pudo enviar el mensaje. Revísalo y vuelve a intentarlo.',
  INTERNAL: 'No se pudo completar la respuesta. Inténtalo de nuevo.',
} satisfies Record<ConversationStreamErrorCode, string>;

export type ConversationTurnOutcome<T> =
  | { kind: 'completed'; answer: T }
  | { kind: 'timedOut' }
  | { kind: 'failed'; error: unknown };

/**
 * La respuesta apunta a una pregunta que ya se respondió, que quedó atrás en el
 * hilo o que no es de esta conversación. El cliente la distingue de un error
 * técnico para volver a pedir el dato.
 */
export class AiQuestionUnavailableError extends ConflictException {}

/**
 * Espera el turno hasta el plazo. El turno no se cancela al vencer: la respuesta
 * se guarda igual y el reintento con el mismo `clientMessageId` la devuelve.
 * Nunca rechaza, para que el stream siempre pueda cerrar con `done` o `error`.
 */
export async function settleConversationTurnWithDeadline<T>(
  turn: Promise<T>,
  deadlineMs: number,
): Promise<ConversationTurnOutcome<T>> {
  let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<ConversationTurnOutcome<T>>((resolve) => {
    deadlineTimer = setTimeout(() => resolve({ kind: 'timedOut' }), deadlineMs);
  });
  const settled = turn.then(
    (answer): ConversationTurnOutcome<T> => ({ kind: 'completed', answer }),
    (error: unknown): ConversationTurnOutcome<T> => ({
      kind: 'failed',
      error,
    }),
  );
  try {
    return await Promise.race([settled, deadline]);
  } finally {
    if (deadlineTimer) {
      clearTimeout(deadlineTimer);
    }
  }
}

/** Traduce el fallo del turno a un código tipado con mensaje para el usuario. */
export function conversationStreamError(
  error: unknown,
): ConversationStreamError {
  const code = conversationStreamErrorCode(error);
  return { code, message: STREAM_ERROR_MESSAGE[code] };
}

export function conversationTurnTimeoutError(): ConversationStreamError {
  return {
    code: CONVERSATION_STREAM_ERROR_CODE.TURN_TIMEOUT,
    message: STREAM_ERROR_MESSAGE.TURN_TIMEOUT,
  };
}

function conversationStreamErrorCode(
  error: unknown,
): ConversationStreamErrorCode {
  if (
    error instanceof RequestTimeoutException ||
    error instanceof TimeoutError
  ) {
    return CONVERSATION_STREAM_ERROR_CODE.TURN_TIMEOUT;
  }
  if (error instanceof HttpException && error.getStatus() === 429) {
    return isAiDailyCostLimitError(error)
      ? CONVERSATION_STREAM_ERROR_CODE.AI_DAILY_COST_LIMIT_REACHED
      : CONVERSATION_STREAM_ERROR_CODE.INTERNAL;
  }
  if (error instanceof ServiceUnavailableException) {
    return CONVERSATION_STREAM_ERROR_CODE.PROVIDER_UNAVAILABLE;
  }
  if (error instanceof AiQuestionUnavailableError) {
    return CONVERSATION_STREAM_ERROR_CODE.QUESTION_UNAVAILABLE;
  }
  if (error instanceof NotFoundException) {
    return CONVERSATION_STREAM_ERROR_CODE.CONVERSATION_NOT_FOUND;
  }
  if (
    error instanceof BadRequestException ||
    error instanceof ConflictException
  ) {
    return CONVERSATION_STREAM_ERROR_CODE.INVALID_REQUEST;
  }
  return CONVERSATION_STREAM_ERROR_CODE.INTERNAL;
}
