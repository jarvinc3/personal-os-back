import type { JsonObject } from '@personal-os/contracts';
import { INTELLIGENCE_READ_RESULTS } from './agent-evaluation-scenario-intelligence';
import { PLANNING_READ_RESULTS } from './agent-evaluation-scenario-planning';
import { EMAIL_READ_RESULTS } from './agent-evaluation-scenario-email';
import { RECYCLE_BIN_READ_RESULTS } from './agent-evaluation-scenario-recycle-bin';
import { SETTINGS_READ_RESULTS } from './agent-evaluation-scenario-settings';
import { SUBSCRIPTION_READ_RESULTS } from './agent-evaluation-scenario-subscriptions';

/**
 * Datos sintéticos del escenario de evaluación. No salen de la base ni de una
 * persona: son los mismos que el agente vería en la vista de Finanzas del
 * usuario QA en desarrollo, con ids y nombres fijos para que dos ejecuciones se
 * comparen sin depender del estado del entorno.
 */
export const EVALUATION_MONTH = '2026-12';
export const EVALUATION_PREVIOUS_MONTH = '2026-11';

export const EVALUATION_BASE_CURRENCY = 'DOP';

/** Un presupuesto tal como lo devuelve `finance_budget_overview`. */
export type EvaluationBudget = {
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

const BUDGETS: readonly EvaluationBudget[] = [
  {
    budgetId: '7b1f0d2c-5f3a-4b1e-9c4d-1a2b3c4d5e6f',
    categoryName: 'Comida',
    currency: EVALUATION_BASE_CURRENCY,
    spentAmount: '7605.00',
    limitAmount: '6500.00',
    effectiveLimit: '6500.00',
    percentUsed: 117,
    isOverLimit: true,
    alertThresholdPct: 80,
    periodStart: `${EVALUATION_MONTH}-01`,
    periodEnd: `${EVALUATION_MONTH}-31`,
  },
  {
    budgetId: '2c4e6a8b-31d7-4f92-8a05-c6b7d8e9f0a1',
    categoryName: 'Transporte',
    currency: EVALUATION_BASE_CURRENCY,
    spentAmount: '2100.00',
    limitAmount: '3000.00',
    effectiveLimit: '3000.00',
    percentUsed: 70,
    isOverLimit: false,
    alertThresholdPct: 80,
    periodStart: `${EVALUATION_MONTH}-01`,
    periodEnd: `${EVALUATION_MONTH}-31`,
  },
  {
    budgetId: '9d8c7b6a-42e5-4c31-b7d9-0e1f2a3b4c5d',
    categoryName: 'Entretenimiento',
    currency: EVALUATION_BASE_CURRENCY,
    spentAmount: '850.00',
    limitAmount: '1500.00',
    effectiveLimit: '1500.00',
    percentUsed: 56.67,
    isOverLimit: false,
    alertThresholdPct: 80,
    periodStart: `${EVALUATION_MONTH}-01`,
    periodEnd: `${EVALUATION_MONTH}-31`,
  },
];

/** Id de cada presupuesto del escenario, por nombre de categoría. */
export const EVALUATION_BUDGET_ID = {
  comida: '7b1f0d2c-5f3a-4b1e-9c4d-1a2b3c4d5e6f',
  transporte: '2c4e6a8b-31d7-4f92-8a05-c6b7d8e9f0a1',
  entretenimiento: '9d8c7b6a-42e5-4c31-b7d9-0e1f2a3b4c5d',
} as const;

/** Cuentas del escenario, con los ids que el modelo debe copiar. */
export const EVALUATION_ACCOUNT_ID = {
  ahorros: '5c1b7a90-2d4e-4f83-91ab-8c7d6e5f4a3b',
  efectivo: '8e2d4c60-1a3b-4d95-b8c2-7f6a5d4e3c2b',
} as const;

export const EVALUATION_CARD_ID = {
  visa: '3a9f5e70-6b2c-4e18-a4d3-2b1c0f9e8d7c',
} as const;

export const EVALUATION_CATEGORY_ID = {
  comida: 'c1a2b3c4-d5e6-4f70-8a9b-0c1d2e3f4a5b',
  transporte: 'd2b3c4d5-e6f7-4a81-9b0c-1d2e3f4a5b6c',
  entretenimiento: 'e3c4d5e6-f7a8-4b92-8c1d-2e3f4a5b6c7d',
  salud: 'f4d5e6f7-a8b9-4c03-9d2e-3f4a5b6c7d8e',
  sueldo: 'a5e6f7a8-b9c0-4d14-8e3f-4a5b6c7d8e9f',
} as const;

export const EVALUATION_TRANSACTION_ID = {
  pendiente: 'b6f7a8b9-c0d1-4e25-9f40-5b6c7d8e9f01',
  supermercado: 'c7a8b9c0-d1e2-4f36-8a51-6c7d8e9f0a12',
} as const;

type EvaluationAccount = {
  accountId: string;
  name: string;
  institutionName: string;
  type: string;
  currency: string;
  balance: string;
  freeBalance: string;
  isActive: boolean;
};

type EvaluationCard = {
  cardId: string;
  name: string;
  institutionName: string;
  type: string;
  network: string;
  lastFour: string;
  isActive: boolean;
  balances: {
    currency: string;
    balance: string;
    creditLimit: string;
    availableCredit: string;
  }[];
};

type EvaluationCategory = {
  categoryId: string;
  name: string;
  type: string;
  parentId: string | null;
  isSystem: boolean;
};

type EvaluationTransaction = {
  transactionId: string;
  date: string;
  type: string;
  amount: string;
  currency: string;
  status: string;
  merchant: string | null;
  description: string | null;
  categoryId: string | null;
  categoryName: string | null;
  accountId: string | null;
  accountName: string | null;
  cardId: string | null;
  cardName: string | null;
  transferToAccountName: string | null;
  transferToCardName: string | null;
};

const ACCOUNTS: readonly EvaluationAccount[] = [
  {
    accountId: EVALUATION_ACCOUNT_ID.ahorros,
    name: 'Ahorros',
    institutionName: 'Banco Popular',
    type: 'SAVINGS',
    currency: EVALUATION_BASE_CURRENCY,
    balance: '45000.00',
    freeBalance: '45000.00',
    isActive: true,
  },
  {
    accountId: EVALUATION_ACCOUNT_ID.efectivo,
    name: 'Efectivo',
    institutionName: 'En mano',
    type: 'CASH',
    currency: EVALUATION_BASE_CURRENCY,
    balance: '3500.00',
    freeBalance: '3500.00',
    isActive: true,
  },
];

const CARDS: readonly EvaluationCard[] = [
  {
    cardId: EVALUATION_CARD_ID.visa,
    name: 'Visa Popular',
    institutionName: 'Banco Popular',
    type: 'CREDIT',
    network: 'VISA',
    lastFour: '4321',
    isActive: true,
    balances: [
      {
        currency: EVALUATION_BASE_CURRENCY,
        balance: '12500.00',
        creditLimit: '50000.00',
        availableCredit: '37500.00',
      },
    ],
  },
];

const CATEGORIES: readonly EvaluationCategory[] = [
  {
    categoryId: EVALUATION_CATEGORY_ID.comida,
    name: 'Comida',
    type: 'EXPENSE',
    parentId: null,
    isSystem: false,
  },
  {
    categoryId: EVALUATION_CATEGORY_ID.transporte,
    name: 'Transporte',
    type: 'EXPENSE',
    parentId: null,
    isSystem: false,
  },
  {
    categoryId: EVALUATION_CATEGORY_ID.entretenimiento,
    name: 'Entretenimiento',
    type: 'EXPENSE',
    parentId: null,
    isSystem: false,
  },
  {
    categoryId: EVALUATION_CATEGORY_ID.salud,
    name: 'Salud',
    type: 'EXPENSE',
    parentId: null,
    isSystem: false,
  },
  {
    categoryId: EVALUATION_CATEGORY_ID.sueldo,
    name: 'Sueldo',
    type: 'INCOME',
    parentId: null,
    isSystem: true,
  },
];

const TRANSACTIONS: readonly EvaluationTransaction[] = [
  {
    transactionId: EVALUATION_TRANSACTION_ID.pendiente,
    date: `${EVALUATION_MONTH}-08`,
    type: 'DEBIT',
    amount: '850.00',
    currency: EVALUATION_BASE_CURRENCY,
    status: 'PENDING',
    merchant: 'Farmacia Carol',
    description: null,
    categoryId: null,
    categoryName: null,
    cardId: EVALUATION_CARD_ID.visa,
    cardName: 'Visa Popular',
    accountId: null,
    accountName: null,
    transferToAccountName: null,
    transferToCardName: null,
  },
  {
    transactionId: EVALUATION_TRANSACTION_ID.supermercado,
    date: `${EVALUATION_MONTH}-05`,
    type: 'DEBIT',
    amount: '2600.00',
    currency: EVALUATION_BASE_CURRENCY,
    status: 'CONFIRMED',
    merchant: 'Supermercado Nacional',
    description: 'Compra de la semana',
    categoryId: EVALUATION_CATEGORY_ID.comida,
    categoryName: 'Comida',
    cardId: null,
    cardName: null,
    accountId: EVALUATION_ACCOUNT_ID.ahorros,
    accountName: 'Ahorros',
    transferToAccountName: null,
    transferToCardName: null,
  },
];

/**
 * Contexto que el agente recibe del módulo, con la misma forma que devuelve
 * `readContext` de Finanzas. `currentMonth` fija el «mes actual» del escenario.
 */
export const EVALUATION_MODULE_CONTEXT: JsonObject = {
  available: true,
  timeZone: 'America/Santo_Domingo',
  currentMonth: EVALUATION_MONTH,
  baseCurrency: EVALUATION_BASE_CURRENCY,
};

/** Valores por defecto del perfil, con la forma que arma el orquestador. */
export const EVALUATION_USER_DEFAULTS: JsonObject = {
  locale: 'es-DO',
  timezone: 'America/Santo_Domingo',
  weekStartsOn: 1,
};

/** Tono del perfil del usuario QA; `balanced` no agrega instrucciones. */
export const EVALUATION_TONE = 'balanced';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function requestedMonth(args: JsonObject): string {
  const month = args.month;
  if (typeof month !== 'string' || !MONTH_PATTERN.test(month)) {
    return EVALUATION_MONTH;
  }
  return month;
}

/**
 * Resultados de lectura del escenario, con la misma forma que valida cada
 * capacidad. La evaluación nunca ejecuta el proveedor real: esta función es el
 * único origen de los datos que ve el modelo.
 */
export const EVALUATION_READ_RESULTS: Readonly<
  Record<string, (args: JsonObject) => JsonObject>
> = {
  ...PLANNING_READ_RESULTS,
  ...EMAIL_READ_RESULTS,
  ...SUBSCRIPTION_READ_RESULTS,
  ...SETTINGS_READ_RESULTS,
  ...RECYCLE_BIN_READ_RESULTS,
  ...INTELLIGENCE_READ_RESULTS,
  finance_monthly_summary: (args) => ({
    month: requestedMonth(args),
    baseCurrency: EVALUATION_BASE_CURRENCY,
    income: '85000.00',
    expenses: '52340.50',
    cashFlow: '32659.50',
  }),
  finance_budget_overview: (args) => ({
    month: requestedMonth(args),
    baseCurrency: EVALUATION_BASE_CURRENCY,
    budgets: BUDGETS.map((budget) => ({ ...budget })),
  }),
  finance_account_list: () => ({
    accounts: ACCOUNTS.map((account) => ({ ...account })),
  }),
  finance_card_list: () => ({
    cards: CARDS.map((card) => ({
      ...card,
      balances: card.balances.map((balance) => ({ ...balance })),
    })),
  }),
  finance_category_list: (args) => ({
    categories: CATEGORIES.filter((category) =>
      typeof args.type === 'string' ? category.type === args.type : true,
    ).map((category) => ({ ...category })),
  }),
  finance_spending_by_category: (args) => ({
    month: requestedMonth(args),
    baseCurrency: EVALUATION_BASE_CURRENCY,
    total: '23700.50',
    categories: [
      {
        categoryId: EVALUATION_CATEGORY_ID.comida,
        name: 'Comida',
        total: '7605.00',
        share: 0.32,
      },
      {
        categoryId: EVALUATION_CATEGORY_ID.transporte,
        name: 'Transporte',
        total: '2100.00',
        share: 0.09,
      },
      {
        categoryId: EVALUATION_CATEGORY_ID.entretenimiento,
        name: 'Entretenimiento',
        total: '850.00',
        share: 0.04,
      },
      {
        categoryId: null,
        name: 'Sin categoría',
        total: '13145.50',
        share: 0.55,
      },
    ],
  }),
  finance_transaction_list: (args) => ({
    month: args.month ? requestedMonth(args) : null,
    items: TRANSACTIONS.filter(
      (transaction) => !args.status || transaction.status === args.status,
    ).map((transaction) => ({ ...transaction })),
    nextCursor: null,
    hasMore: false,
  }),
  finance_transaction_get: (args) => {
    const found = TRANSACTIONS.find(
      (transaction) => transaction.transactionId === args.transactionId,
    );
    if (!found) {
      throw new Error(
        `El escenario no tiene ese movimiento: ${JSON.stringify(args)}`,
      );
    }
    return { ...found };
  },
  finance_account_get: (args) => {
    const found =
      ACCOUNTS.find((account) => account.accountId === args.accountId) ??
      ACCOUNTS[0];
    return {
      accountId: found.accountId,
      name: found.name,
      type: found.type,
      currency: found.currency,
      balance: found.balance,
      earmarkedAmount: '0.00',
      freeBalance: found.freeBalance,
      institutionId: '718293a4-b5c6-4bd7-9ce8-7d8e9fa0b1c2',
      institutionName: found.institutionName,
      accountNumberLast4: '4321',
      isDefaultForInstitution: false,
      isActive: found.isActive,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
  },
  finance_account_history: (args) => ({
    accountId:
      typeof args.accountId === 'string'
        ? args.accountId
        : EVALUATION_ACCOUNT_ID.ahorros,
    items: [
      {
        historyId: 'event-account-1',
        kind: 'ADJUSTMENT',
        at: '2026-12-05T14:30:00.000Z',
        amount: '1500.00',
        currency: EVALUATION_BASE_CURRENCY,
        payload: { transactionId: EVALUATION_TRANSACTION_ID.supermercado },
      },
    ],
    nextCursor: null,
    hasMore: false,
  }),
  finance_card_get: () => {
    const found = CARDS[0];
    return {
      cardId: found.cardId,
      name: found.name,
      type: found.type,
      network: found.network,
      lastFour: found.lastFour,
      institutionId: '718293a4-b5c6-4bd7-9ce8-7d8e9fa0b1c2',
      institutionName: found.institutionName,
      accountId: EVALUATION_ACCOUNT_ID.ahorros,
      accountName: 'Ahorros',
      statementClosingDay: 15,
      paymentDueDay: 5,
      nextStatementDate: '2026-12-15',
      nextPaymentDueDate: '2027-01-05',
      isActive: found.isActive,
      balances: found.balances.map((balance) => ({ ...balance })),
    };
  },
  finance_card_history: (args) => ({
    cardId:
      typeof args.cardId === 'string' ? args.cardId : EVALUATION_CARD_ID.visa,
    items: [
      {
        historyId: 'event-card-1',
        kind: 'CREDIT_LIMIT',
        at: '2026-12-06T10:00:00.000Z',
        amount: null,
        currency: null,
        payload: { creditLimit: '50000.00' },
      },
    ],
    nextCursor: null,
    hasMore: false,
  }),
  finance_budget_get: (args) => {
    const found =
      BUDGETS.find((budget) => budget.budgetId === args.budgetId) ?? BUDGETS[0];
    const categoryId =
      found.categoryName === 'Transporte'
        ? EVALUATION_CATEGORY_ID.transporte
        : EVALUATION_CATEGORY_ID.comida;
    return {
      budgetId: found.budgetId,
      name: found.categoryName,
      categoryId,
      categoryName: found.categoryName,
      categories: [{ categoryId, name: found.categoryName }],
      includeChildren: true,
      rollover: 'NONE',
      recurring: false,
      periodType: 'MONTHLY',
      periodStart: found.periodStart,
      periodEnd: found.periodEnd,
      amountLimit: found.limitAmount,
      carriedOver: '0.00',
      effectiveLimit: found.effectiveLimit,
      amountSpent: found.spentAmount,
      alertThresholdPct: found.alertThresholdPct,
      percentUsed: found.percentUsed,
      isOverLimit: found.isOverLimit,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    };
  },
  finance_budget_transactions: (args) => ({
    budgetId:
      typeof args.budgetId === 'string'
        ? args.budgetId
        : EVALUATION_BUDGET_ID.comida,
    items: TRANSACTIONS.filter(
      (transaction) => transaction.status === 'CONFIRMED',
    ).map((transaction) => ({ ...transaction })),
    nextCursor: null,
    hasMore: false,
  }),
  finance_currency_list: () => ({ currencies: ['DOP', 'EUR', 'USD'] }),
  finance_entity_lookup: (args) => {
    const refs = Array.isArray(args.refs) ? args.refs : [];
    return {
      items: refs.map((ref) => {
        if (typeof ref !== 'object' || ref === null || Array.isArray(ref)) {
          return null;
        }
        if (ref.type !== 'account' || typeof ref.id !== 'string') {
          return null;
        }
        const account = ACCOUNTS.find(
          (candidate) => candidate.accountId === ref.id,
        );
        return account
          ? {
              id: account.accountId,
              name: account.name,
              type: account.type,
              currency: account.currency,
              balance: account.balance,
              freeBalance: account.freeBalance,
              isActive: account.isActive,
            }
          : null;
      }),
    };
  },
  finance_quick_entry_parse: () => ({
    draft: {
      type: 'DEBIT',
      amount: '500.00',
      currency: EVALUATION_BASE_CURRENCY,
      categoryId: EVALUATION_CATEGORY_ID.comida,
      accountId: EVALUATION_ACCOUNT_ID.ahorros,
      cardId: null,
      date: `${EVALUATION_MONTH}-14`,
      merchant: 'Supermercado Nacional',
      description: null,
    },
    confidence: 0.9,
    missing: [],
  }),
};
