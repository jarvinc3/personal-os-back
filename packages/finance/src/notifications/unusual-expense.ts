/**
 * Regla del aviso de gasto inusual: un gasto se compara con el historial de su
 * categoría en los últimos meses. Sin datos suficientes no hay comparación.
 */

/** Gastos previos que la categoría necesita para poder comparar. */
export const UNUSUAL_EXPENSE_MIN_HISTORY = 5;

/** Veces la mediana del historial que el gasto debe superar. */
export const UNUSUAL_EXPENSE_MEDIAN_FACTOR = 3;

/** Percentil del historial que el gasto debe superar. */
export const UNUSUAL_EXPENSE_PERCENTILE = 0.9;

/** Ventana del historial, hacia atrás desde el gasto evaluado. */
export const UNUSUAL_EXPENSE_HISTORY_MONTHS = 6;

/** Lo que un gasto supera respecto de su categoría, para el copy del aviso. */
export type UnusualExpenseComparison = {
  median: number;
  percentile: number;
  timesMedian: number;
};

type UnusualExpenseInput = {
  amount: number;
  /** Montos del historial de la categoría, sin el gasto evaluado. */
  history: readonly number[];
};

/**
 * Compara un gasto con el historial de su categoría. Es inusual cuando supera
 * las tres veces la mediana y además el percentil 90. Con mediana cero no hay
 * comparación posible: cualquier gasto sería «infinitas veces» lo habitual.
 */
export function compareUnusualExpense({
  amount,
  history,
}: UnusualExpenseInput): UnusualExpenseComparison | null {
  if (history.length < UNUSUAL_EXPENSE_MIN_HISTORY) {
    return null;
  }
  const sorted = [...history].sort((left, right) => left - right);
  const median = medianOf(sorted);
  if (median <= 0 || amount <= median * UNUSUAL_EXPENSE_MEDIAN_FACTOR) {
    return null;
  }
  const percentile = nearestRank(sorted, UNUSUAL_EXPENSE_PERCENTILE);
  if (amount <= percentile) {
    return null;
  }
  return { median, percentile, timesMedian: amount / median };
}

function medianOf(sorted: readonly number[]): number {
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

/** Percentil por rango más cercano: el primer valor que deja ese porcentaje detrás. */
function nearestRank(sorted: readonly number[], fraction: number): number {
  return sorted[Math.max(0, Math.ceil(fraction * sorted.length) - 1)];
}
