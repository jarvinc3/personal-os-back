import { MAX_VIEW_SUGGESTIONS } from './view-suggestion-limits';

export const VIEW_SUGGESTION_BADGE_KIND = {
  BUDGET_USAGE: 'budget_usage',
  BUDGET_LIMIT: 'budget_limit',
} as const;

export type ViewSuggestionBadgeKind =
  (typeof VIEW_SUGGESTION_BADGE_KIND)[keyof typeof VIEW_SUGGESTION_BADGE_KIND];

export type ViewSuggestionBadge = {
  kind: ViewSuggestionBadgeKind;
  categoryName: string;
  percentUsed: number;
  limit: string;
  currency: string;
};

/** Lo que la sugerencia necesita del resultado de `finance_budget_overview`. */
export type BudgetUsageSnapshot = {
  budgetId: string;
  categoryName: string;
  currency: string;
  percentUsed: number;
  effectiveLimit: string;
  alertThresholdPct: number;
  isOverLimit: boolean;
};

/** Sugerencia construida con datos reales, sin pasar por el modelo. */
export type PlannedBudgetSuggestion = {
  suggestionKey: string;
  label: string;
  prompt: string;
  badge: ViewSuggestionBadge;
};

const DEFAULT_ALERT_THRESHOLD_PCT = 80;
const PERCENT_LABEL_DECIMALS = 1;

/**
 * Lee el resultado de la capacidad de presupuestos sin confiar en su forma: el
 * registry devuelve JSON y acá se recorta a los campos que usa la sugerencia.
 */
export function readBudgetUsage(value: unknown): BudgetUsageSnapshot[] | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const budgets = (value as { budgets?: unknown }).budgets;
  if (!Array.isArray(budgets)) {
    return null;
  }
  return budgets.flatMap((budget) => {
    if (!budget || typeof budget !== 'object' || Array.isArray(budget)) {
      return [];
    }
    const row = budget as Record<string, unknown>;
    if (
      typeof row.budgetId !== 'string' ||
      typeof row.categoryName !== 'string' ||
      typeof row.currency !== 'string' ||
      typeof row.percentUsed !== 'number' ||
      typeof row.effectiveLimit !== 'string' ||
      typeof row.isOverLimit !== 'boolean'
    ) {
      return [];
    }
    return [
      {
        budgetId: row.budgetId,
        categoryName: row.categoryName,
        currency: row.currency,
        percentUsed: row.percentUsed,
        effectiveLimit: row.effectiveLimit,
        alertThresholdPct:
          typeof row.alertThresholdPct === 'number'
            ? row.alertThresholdPct
            : DEFAULT_ALERT_THRESHOLD_PCT,
        isOverLimit: row.isOverLimit,
      },
    ];
  });
}

/**
 * Sugerencias de Planificación a partir de los presupuestos reales: el uso de la
 * categoría que pasó su umbral y, para la peor, su tope vigente. La clave es
 * estable por categoría y tipo, así el descarte sobrevive a que cambien el
 * porcentaje o el tope.
 */
export function planBudgetSuggestions(
  budgets: readonly BudgetUsageSnapshot[],
): PlannedBudgetSuggestion[] {
  const alerts = budgets.filter(
    (budget) =>
      budget.isOverLimit || budget.percentUsed >= budget.alertThresholdPct,
  );
  const planned: PlannedBudgetSuggestion[] = [];
  for (const budget of alerts) {
    if (planned.length >= MAX_VIEW_SUGGESTIONS) {
      break;
    }
    const isWorst = planned.length === 0;
    planned.push(usageSuggestion(budget));
    if (isWorst && planned.length < MAX_VIEW_SUGGESTIONS) {
      planned.push(limitSuggestion(budget));
    }
  }
  return planned;
}

export function formatPercentLabel(percentUsed: number): string {
  const rounded = Number(percentUsed.toFixed(PERCENT_LABEL_DECIMALS));
  return Number.isInteger(rounded)
    ? `${rounded}%`
    : `${rounded.toFixed(PERCENT_LABEL_DECIMALS)}%`;
}

function badgeFor(
  budget: BudgetUsageSnapshot,
  kind: ViewSuggestionBadgeKind,
): ViewSuggestionBadge {
  return {
    kind,
    categoryName: budget.categoryName,
    percentUsed: budget.percentUsed,
    limit: budget.effectiveLimit,
    currency: budget.currency,
  };
}

function usageSuggestion(budget: BudgetUsageSnapshot): PlannedBudgetSuggestion {
  return {
    suggestionKey: `${VIEW_SUGGESTION_BADGE_KIND.BUDGET_USAGE}:${budget.budgetId}`,
    label: `${budget.categoryName} ${formatPercentLabel(budget.percentUsed)}`,
    prompt: `¿Cómo voy con el presupuesto de ${budget.categoryName} este mes?`,
    badge: badgeFor(budget, VIEW_SUGGESTION_BADGE_KIND.BUDGET_USAGE),
  };
}

function limitSuggestion(budget: BudgetUsageSnapshot): PlannedBudgetSuggestion {
  return {
    suggestionKey: `${VIEW_SUGGESTION_BADGE_KIND.BUDGET_LIMIT}:${budget.budgetId}`,
    label: `Tope de ${budget.categoryName}`,
    prompt: `¿Qué puedo ajustar para no pasarme del tope de ${budget.categoryName}?`,
    badge: badgeFor(budget, VIEW_SUGGESTION_BADGE_KIND.BUDGET_LIMIT),
  };
}
