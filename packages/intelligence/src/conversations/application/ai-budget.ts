import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

/** Proporción del presupuesto a la que empieza el aviso. */
export const AI_BUDGET_WARNING_RATIO = 0.8;

export const AI_BUDGET_USAGE_STATE = {
  NORMAL: 'normal',
  WARNING: 'warning',
  EXHAUSTED: 'exhausted',
} as const;

export type AiBudgetUsageState =
  (typeof AI_BUDGET_USAGE_STATE)[keyof typeof AI_BUDGET_USAGE_STATE];

export type AiBudgetUsage = {
  usedPercent: number;
  remainingPercent: number;
  state: AiBudgetUsageState;
  resetAt: string;
};

/** Código que ve el modelo cuando el presupuesto frena una escritura. */
export const AI_BUDGET_EXHAUSTED_CODE = 'AI_BUDGET_EXHAUSTED';

/** Explicación al usuario; el costo nunca se muestra. */
export const AI_BUDGET_EXHAUSTED_MESSAGE =
  'El presupuesto de IA de hoy está agotado. Puedo consultar tus datos, pero no hacer cambios hasta mañana.';

/** Indicación interna para que el agente siga leyendo y explique el freno. */
export const AI_BUDGET_EXHAUSTED_INSTRUCTION =
  'El presupuesto diario de IA del usuario está agotado: responde consultas con las herramientas de lectura, pero no propongas ni ejecutes cambios. Explícale en español que podrá hacerlos mañana.';

/** Día del calendario en la zona del usuario, igual que en el resto de la IA. */
const DAY_IN_ZONE_FORMAT = 'yyyy-MM-dd';

/**
 * Estado del presupuesto por la proporción exacta usada, no por el porcentaje
 * truncado: el aviso empieza justo al 80 % y el agotado justo al 100 %.
 */
export function aiBudgetState({
  costUsd,
  limitUsd,
}: {
  costUsd: number;
  limitUsd: number;
}): AiBudgetUsageState {
  if (limitUsd <= 0) {
    return AI_BUDGET_USAGE_STATE.EXHAUSTED;
  }
  const usedRatio = costUsd / limitUsd;
  if (usedRatio >= 1) {
    return AI_BUDGET_USAGE_STATE.EXHAUSTED;
  }
  if (usedRatio >= AI_BUDGET_WARNING_RATIO) {
    return AI_BUDGET_USAGE_STATE.WARNING;
  }
  return AI_BUDGET_USAGE_STATE.NORMAL;
}

/**
 * Porcentaje truncado hacia abajo para no mostrar el umbral antes de que el
 * estado lo alcance. El monto y los dólares nunca salen de esta capa.
 */
export function aiBudgetUsage({
  costUsd,
  limitUsd,
  resetAt,
}: {
  costUsd: number;
  limitUsd: number;
  resetAt: Date;
}): AiBudgetUsage {
  const usedPercent =
    limitUsd > 0
      ? Math.min(100, Math.max(0, Math.floor((costUsd / limitUsd) * 100)))
      : 100;
  return {
    usedPercent,
    remainingPercent: Math.max(0, 100 - usedPercent),
    state: aiBudgetState({ costUsd, limitUsd }),
    resetAt: resetAt.toISOString(),
  };
}

/**
 * Desde la medianoche del usuario hasta la siguiente, en UTC: el día se cuenta
 * en su calendario, no en el del servidor. Sin zona guardada se usa UTC.
 */
export function aiBudgetDayBounds({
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
