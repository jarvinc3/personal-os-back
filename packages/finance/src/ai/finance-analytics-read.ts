import {
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { BANK_CHARGES_GROUP_BY } from '../reconciliation/presentation/dto/bank-charges-query.dto';
import { financeActionInput } from './finance-action-input';
import { monthWindow, monthsWindow } from './finance-ai-dates';
import { asObject, moneyText } from './finance-ai-views';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
/**
 * Tope de la serie de gasto. Cubre un año por semana o sesenta días sueltos; si
 * hay más puntos se mandan los más recientes y el modelo sabe cuántos eran.
 */
const MAX_POINTS = 60;
/** Cargos agrupados: un año de meses o las instituciones que caben en una respuesta. */
const MAX_GROUPS = 12;
const DEFAULT_MONTHS = 6;
const WEEKLY_LIST_LIMIT = 5;
const GRANULARITIES = ['day', 'week', 'month'] as const;

const SPENDING_OVER_TIME_INPUT = z
  .object({
    from: z.iso
      .date()
      .describe('Primer día del rango (AAAA-MM-DD).')
      .optional(),
    to: z.iso.date().describe('Último día del rango (AAAA-MM-DD).').optional(),
    groupBy: z
      .enum(GRANULARITIES)
      .describe('day, week o month. Por defecto month.')
      .optional(),
  })
  .strict();

const WEEKLY_SUMMARY_INPUT = z
  .object({
    weekStart: z.iso
      .date()
      .describe('Lunes de la semana (AAAA-MM-DD); si se omite, la actual.')
      .optional(),
  })
  .strict();

const BANK_CHARGE_INPUT = z
  .object({
    month: z
      .string()
      .regex(MONTH_PATTERN)
      .describe('Mes local AAAA-MM. Si falta, el mes actual.')
      .optional(),
    from: z.iso
      .date()
      .describe('Primer día del rango (AAAA-MM-DD); manda sobre month.')
      .optional(),
    to: z.iso
      .date()
      .describe('Último día del rango (AAAA-MM-DD); manda sobre month.')
      .optional(),
    groupBy: z
      .enum(BANK_CHARGES_GROUP_BY)
      .describe('month, institution o kind. Por defecto month.')
      .optional(),
  })
  .strict();

const SPENDING_POINT_PROPERTIES: Record<string, JsonObject> = {
  date: { type: 'string' },
  expenses: { type: 'string' },
  income: { type: 'string' },
};

const TOP_CATEGORY_PROPERTIES: Record<string, JsonObject> = {
  name: { type: 'string' },
  total: { type: 'string' },
};

const BUDGET_RISK_PROPERTIES: Record<string, JsonObject> = {
  budgetId: { type: 'string' },
  name: { type: 'string' },
  pctUsed: { type: 'number' },
  spent: { type: 'string' },
  limit: { type: 'string' },
};

const INSTALLMENT_PROPERTIES: Record<string, JsonObject> = {
  loanId: { type: 'string' },
  lenderName: { type: 'string' },
  amount: { type: 'string' },
  currency: { type: 'string' },
  dueDate: { type: 'string' },
};

const CARD_DUE_PROPERTIES: Record<string, JsonObject> = {
  cardId: { type: 'string' },
  name: { type: 'string' },
  lastFour: { type: ['string', 'null'] },
  dueDay: { type: 'number' },
};

const BANK_CHARGE_GROUP_PROPERTIES: Record<string, JsonObject> = {
  key: { type: 'string' },
  total: { type: 'string' },
  count: { type: 'number' },
};

export function spendingOverTimeDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_spending_over_time',
    moduleSlug: 'finance',
    title: 'Ver el gasto en el tiempo',
    version: 1,
    description:
      'Devuelve el gasto y el ingreso confirmados por día, semana o mes. Es la lectura para responder cómo evolucionó el gasto. Si hay más de 60 puntos, los más antiguos no se envían y totalPoints dice cuántos eran.',
    input: financeActionInput(SPENDING_OVER_TIME_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string' },
        to: { type: 'string' },
        groupBy: { type: 'string' },
        points: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...SPENDING_POINT_PROPERTIES },
            required: Object.keys(SPENDING_POINT_PROPERTIES),
            additionalProperties: false,
          },
        },
        totalPoints: { type: 'number' },
        hasMore: { type: 'boolean' },
      },
      required: ['from', 'to', 'groupBy', 'points', 'totalPoints', 'hasMore'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        !Array.isArray(output.points) ||
        typeof output.totalPoints !== 'number'
      ) {
        throw new Error('Finance spending over time output is invalid');
      }
      return output;
    },
  });
}

export function weeklySummaryDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_weekly_summary',
    moduleSlug: 'finance',
    title: 'Ver el resumen semanal',
    version: 1,
    description:
      'Devuelve el gasto de la semana, su promedio de las últimas cuatro, las categorías donde más gastó, los presupuestos en riesgo, las cuotas y los pagos de tarjeta que vienen. Úsala para un parte de la semana.',
    input: financeActionInput(WEEKLY_SUMMARY_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        weekStart: { type: 'string' },
        weekEnd: { type: 'string' },
        currency: { type: 'string' },
        expenses: { type: 'string' },
        averageExpenses: { type: 'string' },
        topCategories: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...TOP_CATEGORY_PROPERTIES },
            required: Object.keys(TOP_CATEGORY_PROPERTIES),
            additionalProperties: false,
          },
        },
        budgetsAtRisk: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...BUDGET_RISK_PROPERTIES },
            required: Object.keys(BUDGET_RISK_PROPERTIES),
            additionalProperties: false,
          },
        },
        upcomingInstallments: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...INSTALLMENT_PROPERTIES },
            required: Object.keys(INSTALLMENT_PROPERTIES),
            additionalProperties: false,
          },
        },
        cardDueDates: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...CARD_DUE_PROPERTIES },
            required: Object.keys(CARD_DUE_PROPERTIES),
            additionalProperties: false,
          },
        },
        pendingEmails: { type: 'number' },
      },
      required: [
        'weekStart',
        'weekEnd',
        'currency',
        'expenses',
        'averageExpenses',
        'topCategories',
        'budgetsAtRisk',
        'upcomingInstallments',
        'cardDueDates',
        'pendingEmails',
      ],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.weekStart !== 'string' ||
        !Array.isArray(output.topCategories)
      ) {
        throw new Error('Finance weekly summary output is invalid');
      }
      return output;
    },
  });
}

export function bankChargeListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_bank_charge_list',
    moduleSlug: 'finance',
    title: 'Ver los cargos bancarios',
    version: 1,
    description:
      'Devuelve los cargos y ajustes que cobró el banco en un mes o un rango, con su total y el desglose por mes, institución o tipo. Úsala para responder cuánto se llevó el banco en comisiones.',
    input: financeActionInput(BANK_CHARGE_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string' },
        to: { type: 'string' },
        groupBy: { type: 'string' },
        total: { type: 'string' },
        count: { type: 'number' },
        groups: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...BANK_CHARGE_GROUP_PROPERTIES },
            required: Object.keys(BANK_CHARGE_GROUP_PROPERTIES),
            additionalProperties: false,
          },
        },
        hasMore: { type: 'boolean' },
      },
      required: [
        'from',
        'to',
        'groupBy',
        'total',
        'count',
        'groups',
        'hasMore',
      ],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.total !== 'string' ||
        !Array.isArray(output.groups)
      ) {
        throw new Error('Finance bank charges output is invalid');
      }
      return output;
    },
  });
}

export async function executeSpendingOverTime({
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
  const input = SPENDING_OVER_TIME_INPUT.parse(args);
  const groupBy = input.groupBy ?? 'month';
  const window = spendingWindow({ input, timeZone, now });
  const series = await facade.getSpendingOverTime(
    userId,
    window.from,
    window.to,
    groupBy,
  );
  // La serie llega del más viejo al más nuevo: recortar el principio deja los
  // puntos que el usuario acaba de preguntar.
  const points = series.points.slice(-MAX_POINTS).map((point) => ({
    date: point.date,
    expenses: moneyText(point.expenses),
    income: moneyText(point.income),
  }));
  return {
    from: window.from,
    to: window.to,
    groupBy,
    points,
    totalPoints: series.points.length,
    hasMore: series.points.length > MAX_POINTS,
  };
}

export async function executeWeeklySummary({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = WEEKLY_SUMMARY_INPUT.parse(args);
  const summary = await facade.getWeeklySummary(userId, input.weekStart);
  return {
    weekStart: summary.weekStart,
    weekEnd: summary.weekEnd,
    currency: summary.currency,
    expenses: moneyText(summary.expenses),
    averageExpenses: moneyText(summary.averageExpenses),
    topCategories: summary.topCategories
      .slice(0, WEEKLY_LIST_LIMIT)
      .map((category) => ({
        name: category.name,
        total: moneyText(category.total),
      })),
    budgetsAtRisk: summary.budgetsAtRisk
      .slice(0, WEEKLY_LIST_LIMIT)
      .map((budget) => ({
        budgetId: budget.id,
        name: budget.name,
        pctUsed: budget.pctUsed,
        spent: moneyText(budget.spent),
        limit: moneyText(budget.limit),
      })),
    upcomingInstallments: summary.upcomingInstallments
      .slice(0, WEEKLY_LIST_LIMIT)
      .map((installment) => ({
        loanId: installment.loanId,
        lenderName: installment.lenderName,
        amount: moneyText(installment.amount),
        currency: installment.currency,
        dueDate: installment.dueDate,
      })),
    cardDueDates: summary.cardDueDates
      .slice(0, WEEKLY_LIST_LIMIT)
      .map((card) => ({
        cardId: card.cardId,
        name: card.name,
        lastFour: card.lastFour,
        dueDay: card.dueDay,
      })),
    pendingEmails: summary.pendingEmails,
  };
}

export async function executeBankChargeList({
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
  const input = BANK_CHARGE_INPUT.parse(args);
  const groupBy = input.groupBy ?? 'month';
  const window = bankChargeWindow({ input, timeZone, now });
  const charges = await facade.getBankCharges(userId, {
    from: new Date(window.from),
    to: new Date(window.to),
    groupBy,
  });
  const groups = bankChargeGroups({ charges, groupBy });
  return {
    from: window.from,
    to: window.to,
    groupBy,
    total: moneyText(charges.total),
    count: charges.count,
    groups: groups.slice(0, MAX_GROUPS),
    hasMore: groups.length > MAX_GROUPS,
  };
}

/** El rango pedido o, sin él, los últimos meses en la zona del usuario. */
function spendingWindow({
  input,
  timeZone,
  now,
}: {
  input: z.infer<typeof SPENDING_OVER_TIME_INPUT>;
  timeZone: string;
  now: Date;
}): { from: string; to: string } {
  const fallback = monthsWindow({ months: DEFAULT_MONTHS, timeZone, now });
  return {
    from: input.from ? `${input.from}T00:00:00.000Z` : fallback.from,
    to: input.to ? `${input.to}T23:59:59.999Z` : fallback.to,
  };
}

function bankChargeWindow({
  input,
  timeZone,
  now,
}: {
  input: z.infer<typeof BANK_CHARGE_INPUT>;
  timeZone: string;
  now: Date;
}): { from: string; to: string } {
  if (input.month && !input.from && !input.to) {
    return monthWindow({ month: input.month, timeZone });
  }
  const fallback = input.month
    ? monthWindow({ month: input.month, timeZone })
    : monthsWindow({ months: 1, timeZone, now });
  return {
    from: input.from ? `${input.from}T00:00:00.000Z` : fallback.from,
    to: input.to ? `${input.to}T23:59:59.999Z` : fallback.to,
  };
}

/** La lectura devuelve un solo agrupamiento; aquí se nombra con su clave. */
function bankChargeGroups({
  charges,
  groupBy,
}: {
  charges: Awaited<ReturnType<FinanceFacade['getBankCharges']>>;
  groupBy: (typeof BANK_CHARGES_GROUP_BY)[number];
}): Array<{ key: string; total: string; count: number }> {
  if (groupBy === 'institution') {
    return charges.byInstitution.map((group) => ({
      key: group.name,
      total: moneyText(group.total),
      count: group.count,
    }));
  }
  if (groupBy === 'kind') {
    return charges.byKind.map((group) => ({
      key: group.kind,
      total: moneyText(group.total),
      count: group.count,
    }));
  }
  return charges.byMonth.map((group) => ({
    key: group.month,
    total: moneyText(group.total),
    count: group.count,
  }));
}
