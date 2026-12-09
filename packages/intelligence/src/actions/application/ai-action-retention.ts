import { isJsonObject } from '../../capabilities/ai-capability-definition';
import { shiftUtcMonths } from '../../shared/utc-months';

/** Meses que una acción se conserva completa antes de quedar como resumen. */
export const ACTION_RETENTION_MONTHS = 12;

/**
 * El resumen conserva solo el resultado: si funcionó y, si falló, su código.
 * Nunca el después, los argumentos ni datos derivados de correos.
 */
export type AiActionSummary = {
  ok: boolean;
  error?: string;
};

export type AiActionRedactionSource = {
  id: string;
  result: unknown;
};

export type AiActionRedactionGroup = {
  summary: AiActionSummary | null;
  ids: readonly string[];
};

/** Fecha de corte: lo creado antes deja de conservarse completo. */
export function actionRetentionCutoff(now: Date): Date {
  return shiftUtcMonths(now, -ACTION_RETENTION_MONTHS);
}

/** Lo único que sobrevive del resultado; null si no hay un objeto que resumir. */
export function actionSummary(storedResult: unknown): AiActionSummary | null {
  if (!isJsonObject(storedResult)) {
    return null;
  }
  const summary: AiActionSummary = { ok: storedResult.ok === true };
  if (typeof storedResult.error === 'string') {
    summary.error = storedResult.error;
  }
  return summary;
}

/** Agrupa las filas por resumen para escribir un solo update por grupo. */
export function groupActionsForRedaction(
  actions: readonly AiActionRedactionSource[],
): readonly AiActionRedactionGroup[] {
  const groups = new Map<
    string,
    { summary: AiActionSummary | null; ids: string[] }
  >();
  for (const action of actions) {
    const summary = actionSummary(action.result);
    const key = JSON.stringify(summary);
    const group = groups.get(key);
    if (group) {
      group.ids.push(action.id);
      continue;
    }
    groups.set(key, { summary, ids: [action.id] });
  }
  return [...groups.values()];
}
