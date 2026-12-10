import { ACCOUNT_SCOPE_MODULE_SLUG } from '@personal-os/contracts';
import {
  AI_EVALUATION_INTENT,
  AI_EVALUATION_WORDING,
  type AiEvaluationCaseInput,
} from './agent-evaluation-case';

const FINANCE = 'finance';
const ACCOUNT = ACCOUNT_SCOPE_MODULE_SLUG;

const PROFILE = 'user_profile_update';
const WEEK_START = 'user_week_start_update';
const MODULE_TOGGLE = 'user_module_toggle';
const MODULE_SETTINGS = 'user_module_settings_update';
const BASE_CURRENCY = 'finance_base_currency_update';
const EXCHANGE_RATES = 'finance_exchange_rate_list';
const NOTIFICATION_PREFERENCES = 'notification_preferences_update';
const FINANCE_NOTIFICATIONS = 'finance_notification_preferences_update';
const MARK_READ = 'notification_mark_read';

const { READ, WRITE } = AI_EVALUATION_INTENT;
const { DIRECT, COLLOQUIAL, AMBIGUOUS } = AI_EVALUATION_WORDING;

/**
 * Lote 4 de paridad (#640): los ajustes de la cuenta y de Finanzas que el
 * agente puede cambiar. Jarvin aprobó el 9 dic 2026 que este lote también entre
 * en la evaluación nocturna.
 */
export const SETTINGS_EVALUATION_CASES: readonly AiEvaluationCaseInput[] = [
  {
    id: 'settings-profile-01',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Ponme de nombre Jarvin en el perfil.',
    expectedTool: PROFILE,
    expectedArgs: { fullName: 'Jarvin' },
  },
  {
    id: 'settings-profile-02',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Cambia mi zona horaria a America/New_York.',
    expectedTool: PROFILE,
    expectedArgs: { timezone: 'America/New_York' },
  },
  {
    id: 'settings-week-start-01',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Que mi semana empiece el domingo.',
    expectedTool: WEEK_START,
    expectedArgs: { weekStartsOn: 0 },
  },
  {
    id: 'settings-week-start-02',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Prefiero que la semana arranque en lunes, no en domingo.',
    expectedTool: WEEK_START,
    expectedArgs: { weekStartsOn: 1 },
  },
  {
    id: 'settings-module-toggle-01',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Apaga el módulo de Finanzas.',
    expectedTool: MODULE_TOGGLE,
    expectedArgs: { slug: 'finance', isEnabled: false },
  },
  {
    id: 'settings-module-toggle-02',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Vuelve a encender Finanzas, que la había apagado.',
    expectedTool: MODULE_TOGGLE,
    expectedArgs: { slug: 'finance', isEnabled: true },
  },
  {
    id: 'settings-module-settings-01',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: DIRECT,
    prompt:
      'En los ajustes del módulo de Finanzas, pon la semana empezando en domingo.',
    expectedTool: MODULE_SETTINGS,
    expectedArgs: { slug: 'finance' },
  },
  {
    id: 'settings-module-settings-02',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: AMBIGUOUS,
    prompt: 'Configúrame Finanzas para que la semana empiece el lunes.',
    expectedTool: MODULE_SETTINGS,
    expectedArgs: { slug: 'finance' },
    acceptableTools: [WEEK_START],
  },
  {
    id: 'settings-base-currency-01',
    moduleSlug: FINANCE,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Cambia mi moneda base a dólares.',
    expectedTool: BASE_CURRENCY,
    expectedArgs: { baseCurrency: 'USD' },
  },
  {
    id: 'settings-base-currency-02',
    moduleSlug: FINANCE,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Quiero llevar mis cuentas en euros; pon el euro como moneda base.',
    expectedTool: BASE_CURRENCY,
    expectedArgs: { baseCurrency: 'EUR' },
  },
  {
    id: 'settings-rates-01',
    moduleSlug: FINANCE,
    intent: READ,
    wording: DIRECT,
    prompt: '¿A cómo está el dólar hoy?',
    expectedTool: EXCHANGE_RATES,
    expectedArgs: { quotes: ['USD'] },
  },
  {
    id: 'settings-rates-02',
    moduleSlug: FINANCE,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: 'Dime el tipo de cambio del dólar y del euro contra el peso.',
    expectedTool: EXCHANGE_RATES,
  },
  {
    id: 'settings-finance-notifications-01',
    moduleSlug: FINANCE,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Apaga los recordatorios de suscripciones de Finanzas.',
    expectedTool: FINANCE_NOTIFICATIONS,
    expectedArgs: { subscriptionReminders: false },
  },
  {
    id: 'settings-finance-notifications-02',
    moduleSlug: FINANCE,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Avísame cuando haya un gasto inusual; actívalo.',
    expectedTool: FINANCE_NOTIFICATIONS,
    expectedArgs: { unusualExpense: true },
  },
  {
    id: 'settings-notification-preferences-01',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Silencia las notificaciones de 10 de la noche a 7 de la mañana.',
    expectedTool: NOTIFICATION_PREFERENCES,
  },
  {
    id: 'settings-notification-preferences-02',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Quiero solo notificaciones push, nada por correo.',
    expectedTool: NOTIFICATION_PREFERENCES,
  },
  {
    id: 'settings-mark-read-01',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Marca todas mis notificaciones como leídas.',
    expectedTool: MARK_READ,
  },
  {
    id: 'settings-mark-read-02',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Quita de una vez el aviso de que tengo cosas sin leer.',
    expectedTool: MARK_READ,
  },
];
