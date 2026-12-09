import type { JsonObject } from '@personal-os/contracts';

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
};
