import type { EvaluationReadResults } from './agent-evaluation-turn';

/** La fecha de la cotización del escenario. */
export const EVALUATION_RATES_DATE = '2026-12-09';

/**
 * Tipos de cambio del escenario: una moneda con cotización y otra sin ella, para
 * que la lectura y el informe distingan los dos casos.
 */
export const SETTINGS_READ_RESULTS: EvaluationReadResults = {
  user_profile_get: () => ({
    fullName: 'Usuario QA',
    timezone: 'America/Santo_Domingo',
    locale: 'es-DO',
    weekStartsOn: 1,
    activeModules: ['finance'],
    lastSeenReleaseVersion: '0.136.0',
  }),
  notification_list: () => ({
    items: [],
    nextCursor: null,
    hasMore: false,
  }),
  notification_unread_count: () => ({ count: 2 }),
  finance_exchange_rate_list: () => ({
    baseCurrency: 'DOP',
    date: EVALUATION_RATES_DATE,
    rates: [
      { currency: 'USD', rate: '58.50' },
      { currency: 'EUR', rate: null },
    ],
  }),
};
