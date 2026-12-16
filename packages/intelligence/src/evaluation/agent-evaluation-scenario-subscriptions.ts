import type { JsonObject } from '@personal-os/contracts';
import type { EvaluationReadResults } from './agent-evaluation-turn';

/** Ids de suscripciones, comercios y consultas del escenario. */
export const EVALUATION_SUBSCRIPTION_ID = {
  netflix: '0a1b2c3d-4e5f-4a60-8b71-0c1d2e3f4a5b',
  spotify: '1b2c3d4e-5f60-4b71-9c82-1d2e3f4a5b6c',
  gimnasio: '2c3d4e5f-6071-4c82-8d93-2e3f4a5b6c7d',
} as const;

export const EVALUATION_ALERT_ID = {
  netflix: '3d4e5f60-7182-4d93-9ea4-3f4a5b6c7d8e',
} as const;

export const EVALUATION_MERCHANT_ID = {
  supermercado: '4e5f6071-8293-4ea4-8fb5-4a5b6c7d8e9f',
  uber: '5f607182-93a4-4fb5-9ac6-5b6c7d8e9fa0',
} as const;

export const EVALUATION_RECURRING_ID = {
  netflix: '60718293-a4b5-4ac6-8bd7-6c7d8e9fa0b1',
} as const;

export const EVALUATION_INSTITUTION_ID = {
  popular: '718293a4-b5c6-4bd7-9ce8-7d8e9fa0b1c2',
} as const;

export const EVALUATION_STATEMENT_ID = {
  visa: '8293a4b5-c6d7-4ce8-8df9-8e9fa0b1c2d3',
} as const;

const SUBSCRIPTIONS: readonly JsonObject[] = [
  {
    subscriptionId: EVALUATION_SUBSCRIPTION_ID.netflix,
    name: 'Netflix',
    amount: '900.00',
    currency: 'DOP',
    billingCycle: 'MONTHLY',
    nextBillingDate: '2026-12-15',
    status: 'ACTIVE',
    cardId: '3a9f5e70-6b2c-4e18-a4d3-2b1c0f9e8d7c',
    cardName: 'Visa Popular',
    categoryId: 'e3c4d5e6-f7a8-4b92-8c1d-2e3f4a5b6c7d',
    categoryName: 'Entretenimiento',
  },
  {
    subscriptionId: EVALUATION_SUBSCRIPTION_ID.spotify,
    name: 'Spotify',
    amount: '450.00',
    currency: 'DOP',
    billingCycle: 'MONTHLY',
    nextBillingDate: '2026-12-20',
    status: 'ACTIVE',
    cardId: '3a9f5e70-6b2c-4e18-a4d3-2b1c0f9e8d7c',
    cardName: 'Visa Popular',
    categoryId: 'e3c4d5e6-f7a8-4b92-8c1d-2e3f4a5b6c7d',
    categoryName: 'Entretenimiento',
  },
  {
    subscriptionId: EVALUATION_SUBSCRIPTION_ID.gimnasio,
    name: 'Gimnasio',
    amount: '1800.00',
    currency: 'DOP',
    billingCycle: 'MONTHLY',
    nextBillingDate: '2027-01-02',
    status: 'PAUSED',
    cardId: null,
    cardName: null,
    categoryId: 'f4d5e6f7-a8b9-4c03-9d2e-3f4a5b6c7d8e',
    categoryName: 'Salud',
  },
];

const SUBSCRIPTION_ALERTS: readonly JsonObject[] = [
  {
    alertId: EVALUATION_ALERT_ID.netflix,
    subscriptionId: EVALUATION_SUBSCRIPTION_ID.netflix,
    name: 'Netflix',
    kind: 'PRICE_INCREASE',
    message: 'Netflix subió de 800.00 a 900.00 DOP.',
    triggeredAt: '2026-12-01T09:00:00.000Z',
  },
];

const MERCHANTS: readonly JsonObject[] = [
  {
    merchantId: EVALUATION_MERCHANT_ID.supermercado,
    name: 'Supermercado Nacional',
    categoryId: 'c1a2b3c4-d5e6-4f70-8a9b-0c1d2e3f4a5b',
    aliases: ['Nacional'],
    monthSpend: '7605.00',
    monthMovements: 4,
    possibleDuplicates: 0,
  },
  {
    merchantId: EVALUATION_MERCHANT_ID.uber,
    name: 'Uber',
    categoryId: 'd2b3c4d5-e6f7-4a81-9b0c-1d2e3f4a5b6c',
    aliases: ['UBER *TRIP'],
    monthSpend: '850.00',
    monthMovements: 2,
    possibleDuplicates: 1,
  },
];

const RECURRING: readonly JsonObject[] = [
  {
    patternId: EVALUATION_RECURRING_ID.netflix,
    merchant: 'Netflix',
    subscriptionId: EVALUATION_SUBSCRIPTION_ID.netflix,
    subscriptionName: 'Netflix',
    categoryId: 'e3c4d5e6-f7a8-4b92-8c1d-2e3f4a5b6c7d',
    categoryName: 'Entretenimiento',
    averageAmount: '900.00',
    currency: 'DOP',
    frequency: 'MONTHLY',
    nextExpectedDate: '2026-12-15',
    status: 'CONFIRMED',
    kind: 'SUBSCRIPTION',
    lastSeenAt: '2026-11-15T00:00:00.000Z',
  },
];

const STATEMENTS: readonly JsonObject[] = [
  {
    statementId: EVALUATION_STATEMENT_ID.visa,
    cardId: '3a9f5e70-6b2c-4e18-a4d3-2b1c0f9e8d7c',
    cardName: 'Visa Popular',
    currency: 'DOP',
    cycleStart: '2026-11-01',
    cycleEnd: '2026-11-30',
    dueDate: '2026-12-10',
    closingBalance: '18500.00',
    minimumPayment: '514.00',
    paidAmount: '0.00',
    status: 'CLOSED',
  },
];

/** Lecturas de suscripciones, comercios y consultas del escenario. */
export const SUBSCRIPTION_READ_RESULTS: EvaluationReadResults = {
  finance_subscription_list: (args) => ({
    items: SUBSCRIPTIONS.filter((subscription) =>
      typeof args.status === 'string'
        ? subscription.status === args.status
        : true,
    ).map((subscription) => ({ ...subscription })),
    hasMore: false,
  }),
  finance_subscription_summary: () => ({
    baseCurrency: 'DOP',
    activeCount: 2,
    monthlyCost: '1350.00',
    annualCost: '16200.00',
    previousMonthlyCost: '1250.00',
    realSpendThisMonth: '1350.00',
    realSpendPreviousMonth: '1250.00',
    trend: { direction: 'up', percent: 8 },
    pendingDetectedCount: 1,
    cancelledAnnualSavings: '0.00',
    reminderWindowDays: 3,
    byCurrency: [
      {
        currency: 'DOP',
        monthlyCost: '1350.00',
        annualCost: '16200.00',
        activeCount: 2,
      },
    ],
    upcoming: [],
  }),
  finance_subscription_upcoming: (args) => ({
    from: typeof args.from === 'string' ? args.from : '2026-12-10',
    to: typeof args.to === 'string' ? args.to : '2027-01-09',
    items: [
      {
        subscriptionId: EVALUATION_SUBSCRIPTION_ID.netflix,
        name: 'Netflix',
        amount: '900.00',
        currency: 'DOP',
        nextBillingDate: '2026-12-15',
      },
      {
        subscriptionId: EVALUATION_SUBSCRIPTION_ID.spotify,
        name: 'Spotify',
        amount: '450.00',
        currency: 'DOP',
        nextBillingDate: '2026-12-20',
      },
    ],
    hasMore: false,
  }),
  finance_subscription_alert_list: () => ({
    alerts: SUBSCRIPTION_ALERTS.map((alert) => ({ ...alert })),
    hasMore: false,
  }),
  finance_merchant_list: (args) => ({
    merchants: MERCHANTS.filter((merchant) => {
      const search = args.search;
      if (typeof search !== 'string') {
        return true;
      }
      const name = merchant.name;
      return typeof name === 'string'
        ? name.toLowerCase().includes(search.toLowerCase())
        : false;
    }).map((merchant) => ({ ...merchant })),
    hasMore: false,
  }),
  finance_recurring_list: (args) => ({
    patterns: RECURRING.filter((pattern) =>
      typeof args.status === 'string' ? pattern.status === args.status : true,
    ).map((pattern) => ({ ...pattern })),
    hasMore: false,
  }),
  finance_spending_over_time: (args) => ({
    groupBy: typeof args.groupBy === 'string' ? args.groupBy : 'month',
    points: [
      { date: '2026-10-01', expenses: '18000.00', income: '85000.00' },
      { date: '2026-11-01', expenses: '21000.00', income: '85000.00' },
      { date: '2026-12-01', expenses: '52340.50', income: '85000.00' },
    ],
    totalPoints: 3,
    hasMore: false,
  }),
  finance_weekly_summary: (args) => ({
    weekStart:
      typeof args.weekStart === 'string' ? args.weekStart : '2026-12-07',
    weekEnd: '2026-12-13',
    currency: 'DOP',
    expenses: '2500.00',
    averageExpenses: '2100.00',
    topCategories: [
      {
        categoryId: 'c1a2b3c4-d5e6-4f70-8a9b-0c1d2e3f4a5b',
        name: 'Comida',
        total: '1500.00',
      },
    ],
    upcomingCharges: [],
  }),
  finance_balance_sheet: () => ({
    baseCurrency: 'DOP',
    status: 'COMPLETE',
    issues: [],
    assets: '48500.00',
    liabilities: '12500.00',
    netWorth: '36000.00',
    byCurrency: [
      {
        currency: 'DOP',
        assets: '48500.00',
        liabilities: '12500.00',
        netWorth: '36000.00',
      },
    ],
  }),
  finance_bank_charge_list: (args) => ({
    month: typeof args.month === 'string' ? args.month : '2026-12',
    total: '1450.00',
    count: 2,
    groups: [
      {
        key: 'IMPUESTO_DGII',
        label: 'Impuesto DGII',
        count: 2,
        amount: '1450.00',
      },
    ],
    hasMore: false,
  }),
  finance_card_statement_list: () => ({
    items: STATEMENTS.map((statement) => ({ ...statement })),
    hasMore: false,
  }),
  finance_card_statement_get: (args) => {
    if (args.statementId !== EVALUATION_STATEMENT_ID.visa) {
      throw new Error(
        `El escenario no tiene ese estado de cuenta: ${JSON.stringify(args)}`,
      );
    }
    return {
      statement: { ...STATEMENTS[0] },
      movements: [
        {
          transactionId: 'b6f7a8b9-c0d1-4e25-9f40-5b6c7d8e9f01',
          merchant: 'Farmacia Carol',
          amount: '850.00',
          currency: 'DOP',
          transactionDate: '2026-11-08',
        },
      ],
      movementsTotal: 1,
      payments: [],
      paymentsTotal: 0,
    };
  },
  finance_institution_list: () => ({
    institutions: [
      {
        institutionId: EVALUATION_INSTITUTION_ID.popular,
        name: 'Banco Popular',
        type: 'bank',
        country: 'DO',
        isActive: true,
      },
    ],
    hasMore: false,
  }),
  finance_merchant_suggest: (args) => {
    const query =
      typeof args.merchant === 'string' ? args.merchant.toLowerCase() : '';
    const found = MERCHANTS.find((merchant) => {
      const name = typeof merchant.name === 'string' ? merchant.name : '';
      return query.length > 0 && name.toLowerCase().includes(query);
    });
    if (!found) {
      return { suggestion: null };
    }
    return {
      suggestion: {
        merchantId: found.merchantId,
        name: found.name,
        categoryId: found.categoryId,
        categorySource: null,
      },
    };
  },
  finance_merchant_get: (args) => {
    const found =
      MERCHANTS.find((merchant) => merchant.merchantId === args.merchantId) ??
      MERCHANTS[0];
    const name = typeof found.name === 'string' ? found.name : 'Comercio';
    return {
      merchantId: found.merchantId,
      name,
      normalizedKey: name.toLowerCase(),
      aliases: Array.isArray(found.aliases) ? found.aliases : [],
      categoryId: found.categoryId ?? null,
      categorySource: null,
      domain: null,
      createdAt: '2026-01-15T00:00:00.000Z',
      monthSpend: found.monthSpend ?? '0.00',
      monthMovements: found.monthMovements ?? 0,
    };
  },
  finance_merchant_duplicates: (args) => ({
    merchantId:
      typeof args.merchantId === 'string'
        ? args.merchantId
        : EVALUATION_MERCHANT_ID.uber,
    duplicates: [
      {
        merchantId: EVALUATION_MERCHANT_ID.supermercado,
        name: 'Supermercado Nacional',
        monthSpend: '7605.00',
        monthMovements: 4,
        reason: 'NAME_VARIANT',
      },
    ],
  }),
  finance_subscription_get: (args) => {
    const found =
      SUBSCRIPTIONS.find(
        (subscription) => subscription.subscriptionId === args.subscriptionId,
      ) ?? SUBSCRIPTIONS[0];
    const cardId = typeof found.cardId === 'string' ? found.cardId : null;
    const cardName = typeof found.cardName === 'string' ? found.cardName : null;
    return {
      subscriptionId: found.subscriptionId,
      name: found.name,
      amount: found.amount,
      currency: found.currency,
      billingCycle: found.billingCycle,
      billingInterval: 1,
      anchorDate: '2026-01-15',
      nextBillingDate: found.nextBillingDate,
      trialEndsAt: null,
      status: found.status,
      pausedAt: null,
      cancelledAt: null,
      reminderDaysBefore: 3,
      lastChargeMismatch: false,
      lastPaymentAmount: null,
      lastRemindedFor: null,
      cardId,
      cardName,
      accountId: null,
      accountName: null,
      categoryId: found.categoryId ?? null,
      categoryName: found.categoryName ?? null,
      paymentMethod: cardId
        ? {
            type: 'CARD',
            id: cardId,
            name: cardName ?? 'Tarjeta',
            institution: 'Banco Popular',
            last4: '4321',
          }
        : null,
      domain: null,
      manageUrl: null,
      notes: null,
      sourcePatternId: null,
      monthlyEquivalent: found.amount,
      annualEquivalent: found.amount,
      daysUntil: 5,
      createdAt: '2026-01-15T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
  },
  finance_subscription_payments: (args) => ({
    subscriptionId:
      typeof args.subscriptionId === 'string'
        ? args.subscriptionId
        : EVALUATION_SUBSCRIPTION_ID.netflix,
    payments: [
      {
        paymentId: 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f',
        amount: '900.00',
        currency: 'DOP',
        paidAt: '2026-12-15T12:00:00.000Z',
        source: 'MANUAL',
        transactionId: null,
        transaction: null,
      },
    ],
    nextCursor: null,
    hasMore: false,
  }),
};
