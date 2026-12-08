import { HttpException, HttpStatus } from '@nestjs/common';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

/**
 * Código propio del límite diario. La web lo distingue de una espera pasajera
 * del proveedor, que también responde 429.
 */
export const AI_CHAT_DAILY_LIMIT_CODE = 'AI_CHAT_DAILY_LIMIT_REACHED';

/** Día del calendario en la zona del usuario, igual que en el resto de la IA. */
const DAY_IN_ZONE_FORMAT = 'yyyy-MM-dd';

export function aiChatDailyLimitMessage(limit: number): string {
  return `Alcanzaste el límite de ${limit} mensajes del agente por hoy. Vuelve mañana para seguir.`;
}

/** 429 con código propio para que el cliente muestre su propio texto. */
export function aiChatDailyLimitError(limit: number): HttpException {
  return new HttpException(
    {
      code: AI_CHAT_DAILY_LIMIT_CODE,
      message: aiChatDailyLimitMessage(limit),
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

/**
 * Desde la medianoche del usuario hasta la siguiente, en UTC: el día se cuenta
 * en su calendario, no en el del servidor. Sin zona guardada se usa UTC.
 */
export function aiChatDayBounds({
  now,
  timezone,
}: {
  now: Date;
  timezone: string | null;
}): { from: Date; to: Date } {
  const zone = timezone ?? 'UTC';
  const day = formatInTimeZone(now, zone, DAY_IN_ZONE_FORMAT);
  return {
    from: fromZonedTime(`${day}T00:00:00.000`, zone),
    to: fromZonedTime(`${nextDay(day)}T00:00:00.000`, zone),
  };
}

function nextDay(day: string): string {
  const shifted = new Date(`${day}T00:00:00.000Z`);
  shifted.setUTCDate(shifted.getUTCDate() + 1);
  return shifted.toISOString().slice(0, 10);
}
