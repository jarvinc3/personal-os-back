import type {
  AiActionHandler,
  AiCapabilityDefinition,
  JsonObject,
} from '@personal-os/contracts';
import { defineAiAction } from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { isoDay } from '../shared/domain/local-day';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';

const OVERVIEW_INPUT = z
  .object({
    month: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .describe(
        'Mes local en formato AAAA-MM. Si se omite, es el mes actual del usuario.',
      )
      .optional(),
  })
  .strict();

/** Un presupuesto del mes, con el gasto calculado de sus movimientos. */
export type BudgetOverviewRow = {
  budgetId: string;
  categoryName: string;
  currency: string;
  spentAmount: string;
  limitAmount: string;
  effectiveLimit: string;
  percentUsed: number;
  isOverLimit: boolean;
  alertThresholdPct: number;
  periodStart: string;
  periodEnd: string;
};

export type BudgetOverview = {
  month: string;
  baseCurrency: string;
  budgets: BudgetOverviewRow[];
};

type MappedBudget = {
  id: string;
  name: string | null;
  category: { name: string } | null;
  amountLimit: string;
  amountSpent: string;
  /** `mapBudget` solo lo calcula cuando la fila trae el arrastre. */
  effectiveLimit?: string;
  periodStart: Date;
  periodEnd: Date;
  alertThresholdPct: number;
};

const OVERVIEW_ROW_PROPERTIES = {
  budgetId: { type: 'string' },
  categoryName: { type: 'string' },
  currency: { type: 'string' },
  spentAmount: { type: 'string' },
  limitAmount: { type: 'string' },
  effectiveLimit: { type: 'string' },
  percentUsed: { type: 'number' },
  isOverLimit: { type: 'boolean' },
  alertThresholdPct: { type: 'number' },
  periodStart: { type: 'string' },
  periodEnd: { type: 'string' },
} as const;

export function currentMonth(timeZone: string, now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
  }).format(now);
}

/**
 * Filas del mes pedido, ya recortadas a lo que pinta la web y ordenadas por uso
 * de mayor a menor. Un presupuesto entra si su periodo se cruza con el mes.
 */
export function budgetRowsForMonth({
  budgets,
  month,
  baseCurrency,
}: {
  budgets: readonly MappedBudget[];
  month: string;
  baseCurrency: string;
}): BudgetOverviewRow[] {
  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const windowStart = `${month}-01`;
  const windowEnd = `${month}-${String(lastDay).padStart(2, '0')}`;

  return budgets
    .filter(
      (budget) =>
        isoDay(budget.periodStart) <= windowEnd &&
        isoDay(budget.periodEnd) >= windowStart,
    )
    .map((budget) => {
      const spent = toMoney(budget.amountSpent);
      const limit = toMoney(budget.effectiveLimit ?? budget.amountLimit);
      return {
        budgetId: budget.id,
        categoryName: budget.category?.name ?? budget.name ?? 'Presupuesto',
        currency: baseCurrency,
        spentAmount: spent.toFixed(2),
        limitAmount: toMoney(budget.amountLimit).toFixed(2),
        effectiveLimit: limit.toFixed(2),
        percentUsed: limit.isZero()
          ? 0
          : Number(spent.div(limit).times(100).toFixed(2)),
        isOverLimit: spent.greaterThan(limit),
        alertThresholdPct: budget.alertThresholdPct,
        periodStart: isoDay(budget.periodStart),
        periodEnd: isoDay(budget.periodEnd),
      };
    })
    .sort((left, right) => right.percentUsed - left.percentUsed);
}

export function budgetOverviewDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_budget_overview',
    moduleSlug: 'finance',
    title: 'Consultar los presupuestos del mes',
    version: 1,
    description:
      'Devuelve los presupuestos del mes por categoría con lo gastado, el tope vigente, el porcentaje usado y si está sobre el tope. Úsala antes de opinar sobre presupuestos o de proponer un cambio de tope.',
    input: financeActionInput(OVERVIEW_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        month: { type: 'string' },
        baseCurrency: { type: 'string' },
        budgets: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...OVERVIEW_ROW_PROPERTIES },
            required: Object.keys(OVERVIEW_ROW_PROPERTIES),
            additionalProperties: false,
          },
        },
      },
      required: ['month', 'baseCurrency', 'budgets'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = value as BudgetOverview | null;
      if (
        !output ||
        typeof output.month !== 'string' ||
        typeof output.baseCurrency !== 'string' ||
        !Array.isArray(output.budgets)
      ) {
        throw new Error('Finance budget overview output is invalid');
      }
      return output;
    },
  });
}

export async function executeBudgetOverview({
  facade,
  userId,
  timeZone,
  now,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  timeZone: string;
  now: Date;
  args: unknown;
}): Promise<JsonObject> {
  const { month } = OVERVIEW_INPUT.parse(args);
  const [baseCurrency, budgets] = await Promise.all([
    facade.getBaseCurrency(userId),
    facade.listBudgets(userId),
  ]);
  const resolvedMonth = month ?? currentMonth(timeZone, now);
  return {
    month: resolvedMonth,
    baseCurrency,
    budgets: budgetRowsForMonth({
      budgets,
      month: resolvedMonth,
      baseCurrency,
    }),
  };
}
