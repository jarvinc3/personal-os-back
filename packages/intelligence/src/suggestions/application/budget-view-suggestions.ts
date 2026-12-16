import { Prisma } from '@personal-os/database';
import { z } from 'zod';
import type { GeneratedSuggestionAction } from './view-suggestion.generator';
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
  spentAmount: string;
  limitAmount: string;
  effectiveLimit: string;
  percentUsed: number;
  alertThresholdPct: number;
  isOverLimit: boolean;
  periodStart: string;
  periodEnd: string;
};

/** Sugerencia construida con datos reales, sin pasar por el modelo. */
export type PlannedBudgetSuggestion = {
  suggestionKey: string;
  label: string;
  prompt: string;
  badge: ViewSuggestionBadge;
  action?: GeneratedSuggestionAction;
};

/** Capacidad confirmable que propone el chip del tope. */
const BUDGET_LIMIT_ACTION_TYPE = 'finance_budget_update_limit';

const PERCENT_LABEL_DECIMALS = 1;

const BUDGET_USAGE_SCHEMA = z.object({
  budgetId: z.string().min(1),
  categoryName: z.string().min(1),
  currency: z.string().min(1),
  spentAmount: z.string().min(1),
  limitAmount: z.string().min(1),
  effectiveLimit: z.string().min(1),
  percentUsed: z.number(),
  alertThresholdPct: z.number(),
  isOverLimit: z.boolean(),
  periodStart: z.string().min(1),
  periodEnd: z.string().min(1),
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

/**
 * Tope que deja el gasto del periodo en el umbral de alerta, redondeado hacia
 * arriba a la unidad de moneda. Si la cifra no supera el tope guardado (el
 * gasto está justo en el umbral o no hay umbral que perseguir), propone el
 * siguiente múltiplo de 100 por encima del tope guardado.
 */
export function proposedBudgetLimit(budget: BudgetUsageSnapshot): string {
  const currentLimit = new Prisma.Decimal(budget.limitAmount);
  if (budget.alertThresholdPct <= 0) {
    return nextHundredAbove(currentLimit).toFixed(2);
  }
  const spent = new Prisma.Decimal(budget.spentAmount);
  const target = spent.times(100).div(budget.alertThresholdPct).ceil();
  if (target.greaterThan(currentLimit)) {
    return target.toFixed(2);
  }
  return nextHundredAbove(currentLimit).toFixed(2);
}

function nextHundredAbove(limit: Prisma.Decimal): Prisma.Decimal {
  return limit.div(100).floor().plus(1).times(100);
}

/**
 * Motivo que muestra la tarjeta de confirmación: cuánto quedaría el gasto con
 * el tope nuevo, en una frase en español de menos de 160 caracteres.
 */
function budgetLimitReason(
  budget: BudgetUsageSnapshot,
  proposedLimit: string,
): string {
  if (budget.alertThresholdPct <= 0) {
    return `Con ${proposedLimit} amplías el margen del presupuesto.`;
  }
  const percentAfterChange = new Prisma.Decimal(budget.spentAmount)
    .div(proposedLimit)
    .times(100)
    .toNumber();
  return `Con ${proposedLimit} quedarías en un ${formatPercentLabel(percentAfterChange)} y saldrías de la alerta.`;
}

function budgetLimitAction(
  budget: BudgetUsageSnapshot,
): GeneratedSuggestionAction {
  const proposedLimit = proposedBudgetLimit(budget);
  return {
    actionType: BUDGET_LIMIT_ACTION_TYPE,
    arguments: {
      budgetId: budget.budgetId,
      categoryName: budget.categoryName,
      currency: budget.currency,
      spentAmount: budget.spentAmount,
      currentLimit: budget.limitAmount,
      proposedLimit,
      periodStart: budget.periodStart,
      periodEnd: budget.periodEnd,
      reason: budgetLimitReason(budget, proposedLimit),
    },
  };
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
    action: budgetLimitAction(budget),
  };
}
