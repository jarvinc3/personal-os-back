import {
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { SUBSCRIPTION_BREAKDOWNS } from '../subscriptions/presentation/dto/subscription-breakdown-query.dto';
import { SUBSCRIPTION_FREQUENCIES } from '../subscriptions/domain/subscription-list';
import { SUBSCRIPTION_STATUSES } from '../subscriptions/presentation/dto/list-subscriptions-query.dto';
import { financeActionInput } from './finance-action-input';
import {
  READ_CURSOR_INPUT,
  READ_LIMIT_INPUT,
  readPageQuery,
} from './finance-ai-pagination';
import {
  requireOwnedSubscription,
  withDomainNotFound,
} from './finance-ai-targets';
import {
  asObject,
  dateTimeText,
  moneyText,
  nullableMoneyText,
} from './finance-ai-views';

const DEFAULT_PAGE = 20;
const MAX_PAGE = 50;
const UPCOMING_DEFAULT_DAYS = 30;
const UPCOMING_MAX_DAYS = 90;
const ALERT_LIMIT = 20;
/** Un mes de cobros de suscripciones y patrones: más es una lista que nadie lee. */
const UPCOMING_LIMIT = 40;
/** De dónde viene cada cobro previsto, tal como lo lee el modelo. */
const UPCOMING_SUBSCRIPTION = 'SUBSCRIPTION';
const UPCOMING_RECURRING = 'RECURRING';

const FILTERS = z
  .object({
    search: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .describe('Texto del nombre de la suscripción.')
      .optional(),
    status: z
      .enum(SUBSCRIPTION_STATUSES)
      .describe('Solo las que están en ese estado.')
      .optional(),
    currency: z
      .string()
      .regex(/^[A-Za-z]{3}$/)
      .describe('Moneda ISO 4217, por ejemplo DOP.')
      .optional(),
    frequency: z
      .enum(SUBSCRIPTION_FREQUENCIES)
      .describe('MONTHLY, YEARLY u OTHER.')
      .optional(),
  })
  .strict();

const LIST_INPUT = FILTERS.extend({
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE)
    .describe('Suscripciones que quieres ver como máximo.')
    .optional(),
}).strict();

const SUMMARY_INPUT = z
  .object({
    by: z
      .enum(SUBSCRIPTION_BREAKDOWNS)
      .describe(
        'Desglose por category, instrument o currency. Por defecto category.',
      )
      .optional(),
  })
  .strict();

const UPCOMING_INPUT = z
  .object({
    days: z
      .number()
      .int()
      .min(1)
      .max(UPCOMING_MAX_DAYS)
      .describe(
        `Días hacia adelante que quieres ver. Por defecto ${UPCOMING_DEFAULT_DAYS}.`,
      )
      .optional(),
    from: z.iso
      .date()
      .describe('Primer día de la ventana (AAAA-MM-DD); si se omite, hoy.')
      .optional(),
    to: z.iso
      .date()
      .describe('Último día de la ventana (AAAA-MM-DD); manda sobre days.')
      .optional(),
  })
  .strict();

const SUBSCRIPTION_PROPERTIES: Record<string, JsonObject> = {
  subscriptionId: { type: 'string' },
  name: { type: 'string' },
  amount: { type: 'string' },
  currency: { type: 'string' },
  billingCycle: { type: 'string' },
  billingInterval: { type: 'number' },
  nextBillingDate: { type: 'string' },
  status: { type: 'string' },
  trialEndsAt: { type: ['string', 'null'] },
  categoryName: { type: ['string', 'null'] },
  paymentMethod: { type: ['string', 'null'] },
  monthlyEquivalent: { type: 'string' },
  annualEquivalent: { type: 'string' },
  daysUntil: { type: 'number' },
  lastChargeMismatch: { type: 'boolean' },
};

const UPCOMING_ITEM_PROPERTIES: Record<string, JsonObject> = {
  kind: { type: 'string' },
  sourceId: { type: 'string' },
  name: { type: 'string' },
  amount: { type: 'string' },
  currency: { type: 'string' },
  date: { type: 'string' },
  daysUntil: { type: 'number' },
  paymentMethod: { type: ['string', 'null'] },
};

const GET_INPUT = z
  .object({
    subscriptionId: z
      .string()
      .uuid()
      .describe(
        'Id de una suscripción que devolvió finance_subscription_list.',
      ),
  })
  .strict();

const PAYMENTS_INPUT = z
  .object({
    subscriptionId: z
      .string()
      .uuid()
      .describe(
        'Id de una suscripción que devolvió finance_subscription_list.',
      ),
    limit: READ_LIMIT_INPUT,
    cursor: READ_CURSOR_INPUT,
  })
  .strict();

const PAYMENT_METHOD_PROPERTIES: Record<string, JsonObject> = {
  type: { type: 'string' },
  id: { type: 'string' },
  name: { type: 'string' },
  institution: { type: ['string', 'null'] },
  last4: { type: ['string', 'null'] },
};

const SUBSCRIPTION_DETAIL_PROPERTIES: Record<string, JsonObject> = {
  subscriptionId: { type: 'string' },
  name: { type: 'string' },
  amount: { type: 'string' },
  currency: { type: 'string' },
  billingCycle: { type: 'string' },
  billingInterval: { type: 'number' },
  anchorDate: { type: ['string', 'null'] },
  nextBillingDate: { type: 'string' },
  trialEndsAt: { type: ['string', 'null'] },
  status: { type: 'string' },
  pausedAt: { type: ['string', 'null'] },
  cancelledAt: { type: ['string', 'null'] },
  reminderDaysBefore: { type: ['number', 'null'] },
  lastChargeMismatch: { type: 'boolean' },
  lastPaymentAmount: { type: ['string', 'null'] },
  lastRemindedFor: { type: ['string', 'null'] },
  cardId: { type: ['string', 'null'] },
  cardName: { type: ['string', 'null'] },
  accountId: { type: ['string', 'null'] },
  accountName: { type: ['string', 'null'] },
  categoryId: { type: ['string', 'null'] },
  categoryName: { type: ['string', 'null'] },
  paymentMethod: {
    type: ['object', 'null'],
    properties: { ...PAYMENT_METHOD_PROPERTIES },
    required: Object.keys(PAYMENT_METHOD_PROPERTIES),
    additionalProperties: false,
  },
  domain: { type: ['string', 'null'] },
  manageUrl: { type: ['string', 'null'] },
  notes: { type: ['string', 'null'] },
  sourcePatternId: { type: ['string', 'null'] },
  monthlyEquivalent: { type: 'string' },
  annualEquivalent: { type: 'string' },
  daysUntil: { type: 'number' },
  createdAt: { type: ['string', 'null'] },
  updatedAt: { type: ['string', 'null'] },
};

const SUBSCRIPTION_PAYMENT_PROPERTIES: Record<string, JsonObject> = {
  paymentId: { type: 'string' },
  amount: { type: 'string' },
  currency: { type: 'string' },
  paidAt: { type: 'string' },
  source: { type: 'string' },
  transactionId: { type: ['string', 'null'] },
  transaction: {
    type: ['object', 'null'],
    properties: {
      transactionId: { type: 'string' },
      merchant: { type: ['string', 'null'] },
      amount: { type: 'string' },
      currency: { type: 'string' },
      transactionDate: { type: 'string' },
      accountName: { type: ['string', 'null'] },
      cardName: { type: ['string', 'null'] },
    },
    required: [
      'transactionId',
      'merchant',
      'amount',
      'currency',
      'transactionDate',
      'accountName',
      'cardName',
    ],
    additionalProperties: false,
  },
};

const ALERT_PROPERTIES: Record<string, JsonObject> = {
  alertId: { type: 'string' },
  kind: { type: 'string' },
  subscriptionId: { type: 'string' },
  subscriptionName: { type: 'string' },
  date: { type: 'string' },
  currency: { type: 'string' },
  amount: { type: ['string', 'null'] },
  previousAmount: { type: ['string', 'null'] },
  expectedAmount: { type: ['string', 'null'] },
  percent: { type: ['number', 'null'] },
  daysUntil: { type: ['number', 'null'] },
};

export function subscriptionListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_subscription_list',
    moduleSlug: 'finance',
    title: 'Listar las suscripciones',
    version: 1,
    description:
      'Devuelve las suscripciones gestionadas del usuario con su importe, ciclo, próximo cobro y estado. Úsala para responder cuánto paga y cuándo, y para obtener el id antes de pausar, reanudar o registrar un pago.',
    input: financeActionInput(LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        subscriptions: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...SUBSCRIPTION_PROPERTIES },
            required: Object.keys(SUBSCRIPTION_PROPERTIES),
            additionalProperties: false,
          },
        },
        hasMore: { type: 'boolean' },
      },
      required: ['subscriptions', 'hasMore'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.subscriptions)) {
        throw new Error('Finance subscription list output is invalid');
      }
      return output;
    },
  });
}

export function subscriptionSummaryDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_subscription_summary',
    moduleSlug: 'finance',
    title: 'Resumir el gasto en suscripciones',
    version: 1,
    description:
      'Devuelve el costo mensual y anual de las suscripciones activas en la moneda base, el gasto real de este mes y del anterior, la tendencia y el desglose por categoría, método de pago o moneda. Es la lectura para responder cuánto paga al mes en suscripciones.',
    input: financeActionInput(SUMMARY_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        baseCurrency: { type: 'string' },
        activeCount: { type: 'number' },
        monthlyCost: { type: 'string' },
        annualCost: { type: 'string' },
        previousMonthlyCost: { type: 'string' },
        realSpendThisMonth: { type: 'string' },
        realSpendPreviousMonth: { type: 'string' },
        trend: {
          type: ['object', 'null'],
          properties: {
            direction: { type: 'string' },
            percent: { type: 'number' },
          },
          required: ['direction', 'percent'],
          additionalProperties: false,
        },
        cancelledAnnualSavings: { type: 'string' },
        pendingDetectedCount: { type: 'number' },
        byCurrency: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              currency: { type: 'string' },
              monthlyCost: { type: 'string' },
              annualCost: { type: 'string' },
              activeCount: { type: 'number' },
            },
            required: ['currency', 'monthlyCost', 'annualCost', 'activeCount'],
            additionalProperties: false,
          },
        },
        breakdown: {
          type: 'object',
          properties: {
            by: { type: 'string' },
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  key: { type: 'string' },
                  label: { type: 'string' },
                  count: { type: 'number' },
                  amount: { type: 'string' },
                },
                required: ['key', 'label', 'count', 'amount'],
                additionalProperties: false,
              },
            },
          },
          required: ['by', 'items'],
          additionalProperties: false,
        },
      },
      required: [
        'baseCurrency',
        'activeCount',
        'monthlyCost',
        'annualCost',
        'previousMonthlyCost',
        'realSpendThisMonth',
        'realSpendPreviousMonth',
        'trend',
        'cancelledAnnualSavings',
        'pendingDetectedCount',
        'byCurrency',
        'breakdown',
      ],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      const breakdown = asObject(output?.breakdown);
      if (
        !output ||
        typeof output.monthlyCost !== 'string' ||
        typeof output.annualCost !== 'string' ||
        !breakdown ||
        !Array.isArray(breakdown.items)
      ) {
        throw new Error('Finance subscription summary output is invalid');
      }
      return output;
    },
  });
}

export function subscriptionUpcomingDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_subscription_upcoming',
    moduleSlug: 'finance',
    title: 'Ver los próximos cobros',
    version: 1,
    description:
      'Devuelve los cobros previstos de suscripciones y de pagos recurrentes en una ventana de fechas, ordenados por día y sin repetir el mismo cobro. Úsala para responder qué pagos vienen y cuánto suman.',
    input: financeActionInput(UPCOMING_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string' },
        to: { type: 'string' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...UPCOMING_ITEM_PROPERTIES },
            required: Object.keys(UPCOMING_ITEM_PROPERTIES),
            additionalProperties: false,
          },
        },
        hasMore: { type: 'boolean' },
      },
      required: ['from', 'to', 'items', 'hasMore'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.from !== 'string' ||
        typeof output.to !== 'string' ||
        !Array.isArray(output.items)
      ) {
        throw new Error('Finance subscription upcoming output is invalid');
      }
      return output;
    },
  });
}

export function subscriptionAlertListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_subscription_alert_list',
    moduleSlug: 'finance',
    title: 'Ver las alertas de suscripciones',
    version: 1,
    description:
      'Devuelve las alertas activas de suscripciones: cobros vencidos, cambios de importe y renovaciones o pruebas que terminan. Úsala antes de descartarlas y para avisar de un cobro que no coincide.',
    input: financeActionInput(z.object({}).strict()),
    outputSchema: {
      type: 'object',
      properties: {
        alerts: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...ALERT_PROPERTIES },
            required: Object.keys(ALERT_PROPERTIES),
            additionalProperties: false,
          },
        },
        hasMore: { type: 'boolean' },
      },
      required: ['alerts', 'hasMore'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.alerts)) {
        throw new Error('Finance subscription alert output is invalid');
      }
      return output;
    },
  });
}

export function subscriptionGetDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_subscription_get',
    moduleSlug: 'finance',
    title: 'Ver el detalle de una suscripción',
    version: 1,
    description:
      'Devuelve una suscripción propia con su importe, ciclo, próximo cobro, estado, método de pago, categoría, equivalencias y notas. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(GET_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...SUBSCRIPTION_DETAIL_PROPERTIES },
      required: Object.keys(SUBSCRIPTION_DETAIL_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.subscriptionId !== 'string' ||
        typeof output.name !== 'string'
      ) {
        throw new Error('Finance subscription detail output is invalid');
      }
      return output;
    },
  });
}

export function subscriptionPaymentsDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_subscription_payments',
    moduleSlug: 'finance',
    title: 'Ver los pagos de una suscripción',
    version: 1,
    description:
      'Devuelve una página del historial de pagos de una suscripción propia, más recientes primero, con su fuente y el movimiento vinculado si existe. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(PAYMENTS_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        subscriptionId: { type: 'string' },
        payments: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...SUBSCRIPTION_PAYMENT_PROPERTIES },
            required: Object.keys(SUBSCRIPTION_PAYMENT_PROPERTIES),
            additionalProperties: false,
          },
        },
        nextCursor: { type: ['string', 'null'] },
        hasMore: { type: 'boolean' },
      },
      required: ['subscriptionId', 'payments', 'nextCursor', 'hasMore'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.subscriptionId !== 'string' ||
        !Array.isArray(output.payments)
      ) {
        throw new Error('Finance subscription payments output is invalid');
      }
      return output;
    },
  });
}

export async function executeSubscriptionList({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = LIST_INPUT.parse(args);
  const pageSize = input.limit ?? DEFAULT_PAGE;
  const page = await facade.listSubscriptionPage(userId, {
    limit: pageSize,
    ...(input.search ? { q: input.search } : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.currency ? { currency: input.currency } : {}),
    ...(input.frequency ? { frequency: input.frequency } : {}),
  });
  return {
    subscriptions: page.items.map((row) => ({
      subscriptionId: row.id,
      name: row.name,
      amount: moneyText(row.amount),
      currency: row.currency,
      billingCycle: row.billingCycle,
      billingInterval: row.billingInterval,
      nextBillingDate: row.nextBillingDate,
      status: row.status,
      trialEndsAt: row.trialEndsAt,
      categoryName: row.category?.name ?? null,
      paymentMethod: row.paymentMethod?.name ?? null,
      monthlyEquivalent: moneyText(row.monthlyEquivalent),
      annualEquivalent: moneyText(row.annualEquivalent),
      daysUntil: row.daysUntil,
      lastChargeMismatch: row.lastChargeMismatch,
    })),
    hasMore: page.hasMore,
  };
}

export async function executeSubscriptionGet({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { subscriptionId } = GET_INPUT.parse(args);
  const subscription = await requireOwnedSubscription({
    facade,
    userId,
    subscriptionId,
  });
  return subscriptionDetailView(subscription);
}

export async function executeSubscriptionPayments({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = PAYMENTS_INPUT.parse(args);
  const page = await withDomainNotFound({
    code: 'SUBSCRIPTION_NOT_FOUND',
    run: () =>
      facade.listSubscriptionPayments(
        userId,
        input.subscriptionId,
        readPageQuery(input),
      ),
  });
  return {
    subscriptionId: input.subscriptionId,
    payments: page.items.map(subscriptionPaymentView),
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  };
}

export async function executeSubscriptionSummary({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = SUMMARY_INPUT.parse(args);
  const by = input.by ?? 'category';
  const [summary, breakdown] = await Promise.all([
    facade.getSubscriptionsSummary(userId),
    facade.getSubscriptionsBreakdown(userId, by),
  ]);
  return {
    baseCurrency: summary.baseCurrency,
    activeCount: summary.activeCount,
    monthlyCost: moneyText(summary.monthlyCost),
    annualCost: moneyText(summary.annualCost),
    previousMonthlyCost: moneyText(summary.previousMonthlyCost),
    realSpendThisMonth: moneyText(summary.realSpendThisMonth),
    realSpendPreviousMonth: moneyText(summary.realSpendPreviousMonth),
    trend: summary.trend,
    cancelledAnnualSavings: moneyText(summary.cancelledAnnualSavings),
    pendingDetectedCount: summary.pendingDetectedCount,
    byCurrency: summary.byCurrency.map((slice) => ({
      currency: slice.currency,
      monthlyCost: moneyText(slice.monthlyCost),
      annualCost: moneyText(slice.annualCost),
      activeCount: slice.activeCount,
    })),
    breakdown: {
      by: breakdown.by,
      items: breakdown.items.map((item) => ({
        key: item.key,
        label: item.label,
        count: item.count,
        amount: moneyText(item.amount),
      })),
    },
  };
}

export async function executeSubscriptionUpcoming({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPCOMING_INPUT.parse(args);
  const query = {
    days: input.days ?? UPCOMING_DEFAULT_DAYS,
    ...(input.from ? { from: input.from } : {}),
    ...(input.to ? { to: input.to } : {}),
  };
  const [subscriptions, recurring] = await Promise.all([
    facade.getUpcomingSubscriptions(userId, query),
    facade.getUpcomingRecurring(userId, { days: query.days }),
  ]);
  const items = mergeUpcoming({
    subscriptions: subscriptions.items.map(upcomingSubscriptionItem),
    recurring,
  });
  return {
    from: subscriptions.from,
    to: subscriptions.to,
    items: items.slice(0, UPCOMING_LIMIT),
    hasMore: items.length > UPCOMING_LIMIT,
  };
}

type UpcomingSubscription = Awaited<
  ReturnType<FinanceFacade['getUpcomingSubscriptions']>
>['items'][number];

type UpcomingPattern = Awaited<
  ReturnType<FinanceFacade['getUpcomingRecurring']>
>[number];

/** Un cobro previsto, con el mismo contrato para suscripciones y patrones. */
type UpcomingCharge = {
  kind: string;
  sourceId: string;
  name: string;
  amount: string;
  currency: string;
  date: string;
  daysUntil: number;
  paymentMethod: string | null;
};

function upcomingSubscriptionItem(item: UpcomingSubscription): UpcomingCharge {
  return {
    kind: UPCOMING_SUBSCRIPTION,
    sourceId: item.subscriptionId,
    name: item.name,
    amount: moneyText(item.amount),
    currency: item.currency,
    date: item.date,
    daysUntil: item.daysUntil,
    paymentMethod: item.paymentMethod?.name ?? null,
  };
}

function upcomingRecurringItem(pattern: UpcomingPattern): UpcomingCharge {
  return {
    kind: UPCOMING_RECURRING,
    sourceId: pattern.id,
    name: pattern.merchantName,
    amount: moneyText(pattern.avgAmount),
    currency: pattern.currency,
    date: pattern.nextExpectedDate,
    daysUntil: pattern.daysUntil,
    paymentMethod: null,
  };
}

/**
 * Los dos orígenes, ordenados por día. Un patrón recurrente que se llama igual
 * que una suscripción es el mismo cobro: se queda el de suscripciones, que trae
 * el método de pago resuelto.
 */
function mergeUpcoming({
  subscriptions,
  recurring,
}: {
  subscriptions: readonly UpcomingCharge[];
  recurring: readonly UpcomingPattern[];
}): UpcomingCharge[] {
  const subscribedNames = new Set(
    subscriptions.map((item) => item.name.toLowerCase()),
  );
  const matchesSubscription = (pattern: UpcomingPattern): boolean =>
    subscribedNames.has(pattern.merchantName.toLowerCase());
  return [
    ...subscriptions,
    ...recurring
      .filter((pattern) => !matchesSubscription(pattern))
      .map(upcomingRecurringItem),
  ].sort(
    (left, right) =>
      left.date.localeCompare(right.date) ||
      left.name.localeCompare(right.name),
  );
}

export async function executeSubscriptionAlertList({
  facade,
  userId,
}: {
  facade: FinanceFacade;
  userId: string;
}): Promise<JsonObject> {
  const alerts = await facade.getSubscriptionAlerts(userId);
  return {
    alerts: alerts.slice(0, ALERT_LIMIT).map((alert) => ({
      alertId: alert.id,
      kind: alert.kind,
      subscriptionId: alert.subscriptionId,
      subscriptionName: alert.subscriptionName,
      date: alert.date,
      currency: alert.currency,
      amount: alert.amount === null ? null : moneyText(alert.amount),
      previousAmount:
        alert.previousAmount === null ? null : moneyText(alert.previousAmount),
      expectedAmount:
        alert.expectedAmount === null ? null : moneyText(alert.expectedAmount),
      percent: alert.percent,
      daysUntil: alert.daysUntil,
    })),
    hasMore: alerts.length > ALERT_LIMIT,
  };
}

type SubscriptionDetailRow = Awaited<
  ReturnType<FinanceFacade['getSubscription']>
>;

type SubscriptionPaymentRow = Awaited<
  ReturnType<FinanceFacade['listSubscriptionPayments']>
>['items'][number];

function subscriptionDetailView(
  subscription: SubscriptionDetailRow,
): JsonObject {
  const method = subscription.paymentMethod;
  return {
    subscriptionId: subscription.id,
    name: subscription.name,
    amount: moneyText(subscription.amount),
    currency: subscription.currency,
    billingCycle: subscription.billingCycle,
    billingInterval: subscription.billingInterval,
    anchorDate: subscription.anchorDate ?? null,
    nextBillingDate: subscription.nextBillingDate,
    trialEndsAt: subscription.trialEndsAt,
    status: subscription.status,
    pausedAt: dateTimeText(subscription.pausedAt),
    cancelledAt: dateTimeText(subscription.cancelledAt),
    reminderDaysBefore: subscription.reminderDaysBefore ?? null,
    lastChargeMismatch: subscription.lastChargeMismatch,
    lastPaymentAmount: nullableMoneyText(subscription.lastPaymentAmount),
    lastRemindedFor: subscription.lastRemindedFor,
    cardId: subscription.cardId,
    cardName: subscription.cardName,
    accountId: subscription.accountId,
    accountName: subscription.accountName,
    categoryId: subscription.categoryId,
    categoryName: subscription.category?.name ?? null,
    paymentMethod: method
      ? {
          type: method.type,
          id: method.id,
          name: method.name,
          institution: method.institution,
          last4: method.last4,
        }
      : null,
    domain: subscription.domain,
    manageUrl: subscription.manageUrl,
    notes: subscription.notes,
    sourcePatternId: subscription.sourcePatternId,
    monthlyEquivalent: moneyText(
      subscription.monthlyEquivalent ?? subscription.amount,
    ),
    annualEquivalent: moneyText(
      subscription.annualEquivalent ?? subscription.amount,
    ),
    daysUntil: subscription.daysUntil ?? 0,
    createdAt: dateTimeText(subscription.createdAt),
    updatedAt: dateTimeText(subscription.updatedAt),
  };
}

function subscriptionPaymentView(payment: SubscriptionPaymentRow): JsonObject {
  return {
    paymentId: payment.id,
    amount: moneyText(payment.amount),
    currency: payment.currency,
    paidAt: dateTimeText(payment.paidAt) ?? '',
    source: payment.source,
    transactionId: payment.transactionId,
    transaction: payment.transaction
      ? {
          transactionId: payment.transaction.id,
          merchant: payment.transaction.merchant,
          amount: moneyText(payment.transaction.amount),
          currency: payment.transaction.currency,
          transactionDate:
            dateTimeText(payment.transaction.transactionDate) ?? '',
          accountName: payment.transaction.accountName,
          cardName: payment.transaction.cardName,
        }
      : null,
  };
}
