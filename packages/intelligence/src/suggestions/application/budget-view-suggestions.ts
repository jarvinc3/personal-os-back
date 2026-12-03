import { z } from 'zod';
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

const PERCENT_LABEL_DECIMALS = 1;

const BUDGET_USAGE_SCHEMA = z.object({
  budgetId: z.string().min(1),
  categoryName: z.string().min(1),
  currency: z.string().min(1),
  percentUsed: z.number(),
  effectiveLimit: z.string().min(1),
  alertThresholdPct: z.number(),
  isOverLimit: z.boolean(),
});

const BUDGET_OVERVIEW_SCHEMA = z.object({
  budgets: z.array(BUDGET_USAGE_SCHEMA),
});

/**
 * Tipa el resultado de la capacidad de presupuestos. La capacidad ya validó su
 * salida; una forma distinta es un contrato roto y se avisa en vez de mostrar la
 * vista sin sugerencias como si no hubiera presupuestos.
 */
export function parseBudgetUsage(value: unknown): BudgetUsageSnapshot[] {
  const parsed = BUDGET_OVERVIEW_SCHEMA.safeParse(value);
  if (!parsed.success) {
    throw new Error(
      `finance_budget_overview devolvió una forma inesperada: ${parsed.error.message}`,
    );
  }
  return parsed.data.budgets;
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
