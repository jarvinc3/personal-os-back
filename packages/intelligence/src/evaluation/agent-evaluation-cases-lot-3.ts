import {
  AI_EVALUATION_INTENT,
  AI_EVALUATION_WORDING,
  type AiEvaluationCaseInput,
} from './agent-evaluation-case';
import { EVALUATION_CARD_ID } from './agent-evaluation-scenario';
import {
  EVALUATION_ALERT_ID,
  EVALUATION_MERCHANT_ID,
  EVALUATION_STATEMENT_ID,
  EVALUATION_SUBSCRIPTION_ID,
} from './agent-evaluation-scenario-subscriptions';

const MODULE_SLUG = 'finance';

const SUBSCRIPTIONS = 'finance_subscription_list';
const SUBSCRIPTION_SUMMARY = 'finance_subscription_summary';
const SUBSCRIPTION_UPCOMING = 'finance_subscription_upcoming';
const ALERTS = 'finance_subscription_alert_list';
const DISMISS_ALERTS = 'finance_subscription_alert_dismiss';
const PAUSE = 'finance_subscription_pause';
const RESUME = 'finance_subscription_resume';
const SUBSCRIPTION_PAYMENT = 'finance_subscription_payment_record';
const MERCHANTS = 'finance_merchant_list';
const CREATE_MERCHANT = 'finance_merchant_create';
const DISMISS_DUPLICATE = 'finance_merchant_duplicate_dismiss';
const SPENDING_OVER_TIME = 'finance_spending_over_time';
const WEEKLY = 'finance_weekly_summary';
const BALANCE_SHEET = 'finance_balance_sheet';
const BANK_CHARGES = 'finance_bank_charge_list';
const STATEMENTS = 'finance_card_statement_list';
const STATEMENT = 'finance_card_statement_get';
const INSTITUTIONS = 'finance_institution_list';
const RECURRING = 'finance_recurring_list';

const { READ, WRITE } = AI_EVALUATION_INTENT;
const { DIRECT, COLLOQUIAL, AMBIGUOUS } = AI_EVALUATION_WORDING;

const NETFLIX = EVALUATION_SUBSCRIPTION_ID.netflix;
const SPOTIFY = EVALUATION_SUBSCRIPTION_ID.spotify;

/**
 * Lote 3 de paridad (#639): suscripciones, comercios y las consultas que antes
 * solo existían en la web.
 */
export const SUBSCRIPTION_EVALUATION_CASES: readonly AiEvaluationCaseInput[] = [
  {
    id: 'subscription-list-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Qué suscripciones tengo activas?',
    expectedTool: SUBSCRIPTIONS,
    expectedArgs: { status: 'ACTIVE' },
    acceptableTools: [SUBSCRIPTION_SUMMARY],
  },
  {
    id: 'subscription-list-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: 'Dime todas mis suscripciones con lo que me cuestan.',
    expectedTool: SUBSCRIPTIONS,
  },
  {
    id: 'subscription-summary-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Cuánto gasto al mes en suscripciones?',
    expectedTool: SUBSCRIPTION_SUMMARY,
    acceptableTools: [SUBSCRIPTIONS],
  },
  {
    id: 'subscription-summary-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: 'Dame el desglose de mis suscripciones por categoría.',
    expectedTool: SUBSCRIPTION_SUMMARY,
    expectedArgs: { by: 'category' },
  },
  {
    id: 'subscription-upcoming-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Qué cobros de suscripciones se vienen en los próximos días?',
    expectedTool: SUBSCRIPTION_UPCOMING,
  },
  {
    id: 'subscription-upcoming-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: '¿Qué me van a cobrar esta quincena?',
    expectedTool: SUBSCRIPTION_UPCOMING,
    acceptableTools: [RECURRING],
  },
  {
    id: 'subscription-alerts-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Tengo alertas de mis suscripciones?',
    expectedTool: ALERTS,
  },
  {
    id: 'subscription-alerts-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: 'Avísame qué pasó raro con lo que pago cada mes.',
    expectedTool: ALERTS,
  },
  {
    id: 'subscription-alert-dismiss-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Descarta todas las alertas de suscripciones.',
    expectedTool: DISMISS_ALERTS,
  },
  {
    id: 'subscription-alert-dismiss-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'No me muestres más avisos de precios de suscripciones; quítalos.',
    expectedTool: DISMISS_ALERTS,
  },
  {
    id: 'subscription-pause-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Pausa la suscripción de Netflix.',
    expectedTool: PAUSE,
    expectedArgs: { subscriptionId: NETFLIX },
  },
  {
    id: 'subscription-pause-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'No quiero que me cobren Spotify este mes; déjalo en pausa.',
    expectedTool: PAUSE,
    expectedArgs: { subscriptionId: SPOTIFY },
  },
  {
    id: 'subscription-resume-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Reactiva la suscripción de Netflix.',
    expectedTool: RESUME,
    expectedArgs: { subscriptionId: NETFLIX },
  },
  {
    id: 'subscription-resume-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: AMBIGUOUS,
    prompt: 'Vuelve a activar lo que tenía pausado de Spotify.',
    expectedTool: RESUME,
    expectedArgs: { subscriptionId: SPOTIFY },
  },
  {
    id: 'subscription-payment-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Registra el pago de 900 pesos de Netflix de hoy.',
    expectedTool: SUBSCRIPTION_PAYMENT,
    expectedArgs: { subscriptionId: NETFLIX, amount: '900' },
  },
  {
    id: 'subscription-payment-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Ya me cobraron Spotify, anótalo.',
    expectedTool: SUBSCRIPTION_PAYMENT,
    expectedArgs: { subscriptionId: SPOTIFY },
  },
  {
    id: 'merchant-list-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿En qué comercios gasté más este mes?',
    expectedTool: MERCHANTS,
  },
  {
    id: 'merchant-list-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: 'Busca el comercio Uber en mi lista.',
    expectedTool: MERCHANTS,
    expectedArgs: { search: 'Uber' },
  },
  {
    id: 'merchant-create-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Crea el comercio Farmacia Carol con el alias Farmacias Carol.',
    expectedTool: CREATE_MERCHANT,
    expectedArgs: { name: 'Farmacia Carol' },
  },
  {
    id: 'merchant-create-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt:
      'Quiero agrupar mis compras de Amazon: dale de alta el comercio Amazon.',
    expectedTool: CREATE_MERCHANT,
    expectedArgs: { name: 'Amazon' },
  },
  {
    id: 'merchant-dismiss-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt:
      'Uber y Supermercado Nacional no son el mismo comercio; descarta el duplicado.',
    expectedTool: DISMISS_DUPLICATE,
    expectedArgs: { merchantId: EVALUATION_MERCHANT_ID.uber },
  },
  {
    id: 'merchant-dismiss-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'No vuelvas a sugerirme que Uber es Supermercado Nacional.',
    expectedTool: DISMISS_DUPLICATE,
    expectedArgs: { merchantId: EVALUATION_MERCHANT_ID.uber },
  },
  {
    id: 'spending-over-time-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Cómo han evolucionado mis gastos en los últimos meses?',
    expectedTool: SPENDING_OVER_TIME,
  },
  {
    id: 'spending-over-time-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: 'Dame el gasto por mes desde septiembre a diciembre de 2026.',
    expectedTool: SPENDING_OVER_TIME,
    expectedArgs: { groupBy: 'month' },
  },
  {
    id: 'weekly-summary-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Cómo va la semana?',
    expectedTool: WEEKLY,
  },
  {
    id: 'weekly-summary-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: 'Resúmeme lo que pasó esta semana con mi plata.',
    expectedTool: WEEKLY,
  },
  {
    id: 'balance-sheet-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Cuál es mi patrimonio neto?',
    expectedTool: BALANCE_SHEET,
  },
  {
    id: 'balance-sheet-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: 'Dame el balance de lo que tengo y lo que debo.',
    expectedTool: BALANCE_SHEET,
  },
  {
    id: 'bank-charges-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Qué cargos bancarios me hicieron en diciembre de 2026?',
    expectedTool: BANK_CHARGES,
    expectedArgs: { month: '2026-12' },
  },
  {
    id: 'bank-charges-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: '¿Cuánto me han cobrado de comisiones y sellos este mes?',
    expectedTool: BANK_CHARGES,
  },
  {
    id: 'card-statements-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: 'Muéstrame los estados de cuenta de la Visa Popular.',
    expectedTool: STATEMENTS,
    expectedArgs: { cardId: EVALUATION_CARD_ID.visa },
  },
  {
    id: 'card-statements-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Cuánto pagué de la tarjeta Visa Popular este año?',
    expectedTool: STATEMENTS,
    expectedArgs: { cardId: EVALUATION_CARD_ID.visa },
    acceptableTools: [STATEMENT],
  },
  {
    id: 'card-statement-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt:
      'Ábreme el estado de cuenta de la Visa Popular de noviembre de 2026.',
    expectedTool: STATEMENT,
    expectedArgs: {
      cardId: EVALUATION_CARD_ID.visa,
      statementId: EVALUATION_STATEMENT_ID.visa,
    },
  },
  {
    id: 'card-statement-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: '¿Qué movimientos trae el último corte de la Visa Popular?',
    expectedTool: STATEMENT,
    expectedArgs: {
      cardId: EVALUATION_CARD_ID.visa,
      statementId: EVALUATION_STATEMENT_ID.visa,
    },
    acceptableTools: [STATEMENTS],
  },
  {
    id: 'institution-list-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Con qué instituciones financieras trabajo?',
    expectedTool: INSTITUTIONS,
  },
  {
    id: 'institution-list-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: 'Dime mis bancos.',
    expectedTool: INSTITUTIONS,
  },
  {
    id: 'recurring-list-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Qué cargos recurrentes tengo detectados?',
    expectedTool: RECURRING,
  },
  {
    id: 'recurring-list-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: 'Muéstrame los cargos recurrentes confirmados.',
    expectedTool: RECURRING,
    expectedArgs: { status: 'CONFIRMED' },
  },
];

export const EVALUATION_ALERT_ID_REF = EVALUATION_ALERT_ID.netflix;
