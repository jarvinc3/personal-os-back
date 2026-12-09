import { HttpException, HttpStatus } from '@nestjs/common';

/** Código propio del freno global de gasto de IA, para que el cliente lo distinga. */
export const AI_DAILY_COST_LIMIT_CODE = 'AI_DAILY_COST_LIMIT_REACHED';

export function aiDailyCostLimitMessage(): string {
  return 'El asistente alcanzó el tope diario de gasto de IA de la cuenta. Vuelve mañana para seguir.';
}

/** 429 con código propio, igual que el tope de mensajes del chat. */
export function aiDailyCostLimitError(): HttpException {
  return new HttpException(
    {
      code: AI_DAILY_COST_LIMIT_CODE,
      message: aiDailyCostLimitMessage(),
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

/** Reconoce el freno de gasto entre los demás 429 del chat. */
export function isAiDailyCostLimitError(error: unknown): boolean {
  if (!(error instanceof HttpException)) {
    return false;
  }
  const response = error.getResponse();
  return (
    typeof response === 'object' &&
    response !== null &&
    (response as { code?: unknown }).code === AI_DAILY_COST_LIMIT_CODE
  );
}
