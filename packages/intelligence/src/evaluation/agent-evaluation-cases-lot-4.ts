import { ACCOUNT_SCOPE_MODULE_SLUG } from '@personal-os/contracts';
import {
  AI_EVALUATION_INTENT,
  AI_EVALUATION_WORDING,
  type AiEvaluationCaseInput,
} from './agent-evaluation-case';

const FINANCE = 'finance';
const ACCOUNT = ACCOUNT_SCOPE_MODULE_SLUG;

const PROFILE_GET = 'user_profile_get';
const PROFILE = 'user_profile_update';
const WEEK_START = 'user_week_start_update';
const RELEASE_NOTES_SEEN = 'user_release_notes_seen_mark';
const MODULE_TOGGLE = 'user_module_toggle';
const MODULE_SETTINGS = 'user_module_settings_update';
const BASE_CURRENCY = 'finance_base_currency_update';
const EXCHANGE_RATES = 'finance_exchange_rate_list';
const NOTIFICATION_PREFERENCES = 'notification_preferences_update';
const NOTIFICATION_LIST = 'notification_list';
const NOTIFICATION_UNREAD_COUNT = 'notification_unread_count';
const NOTIFICATION_CREATE = 'notification_create';
const NOTIFICATION_MARK_READ = 'notification_mark_read';
const FINANCE_NOTIFICATIONS = 'finance_notification_preferences_update';
const MARK_READ = NOTIFICATION_MARK_READ;

const { READ, WRITE } = AI_EVALUATION_INTENT;
const { DIRECT, COLLOQUIAL, AMBIGUOUS } = AI_EVALUATION_WORDING;

/**
 * Lote 4 de paridad: los ajustes de la cuenta y de Finanzas que el agente puede
 * cambiar (#640) y la lectura de la cuenta y las notificaciones con la creación
 * de avisos propios (#716). Jarvin aprobó el 9 dic 2026 que este lote también
 * entre en la evaluación nocturna.
 */
export const SETTINGS_EVALUATION_CASES: readonly AiEvaluationCaseInput[] = [
  {
    id: 'account-profile-get-01',
    moduleSlug: ACCOUNT,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Cómo está configurado mi perfil?',
    expectedTool: PROFILE_GET,
  },
  {
    id: 'account-profile-get-02',
    moduleSlug: ACCOUNT,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: 'Dime en qué idioma y zona horaria tengo la cuenta.',
    expectedTool: PROFILE_GET,
  },
  {
    id: 'account-notification-list-01',
    moduleSlug: ACCOUNT,
    intent: READ,
    wording: DIRECT,
    prompt: 'Muéstrame mis notificaciones.',
    expectedTool: NOTIFICATION_LIST,
  },
  {
    id: 'account-notification-list-02',
    moduleSlug: ACCOUNT,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: 'Revisa mi bandeja de avisos recientes.',
    expectedTool: NOTIFICATION_LIST,
  },
  {
    id: 'account-notification-unread-01',
    moduleSlug: ACCOUNT,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Cuántas notificaciones tengo sin leer?',
    expectedTool: NOTIFICATION_UNREAD_COUNT,
  },
  {
    id: 'account-notification-unread-02',
    moduleSlug: ACCOUNT,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: 'Dime cuántos avisos tengo pendientes por leer.',
    expectedTool: NOTIFICATION_UNREAD_COUNT,
  },
  {
    id: 'account-release-notes-seen-01',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Marca como vista la versión 0.137.0 de Novedades.',
    expectedTool: RELEASE_NOTES_SEEN,
    expectedArgs: { version: '0.137.0' },
  },
  {
    id: 'account-release-notes-seen-02',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Ya vi las Novedades de la versión 0.136.0.',
    expectedTool: RELEASE_NOTES_SEEN,
    expectedArgs: { version: '0.136.0' },
  },
  {
    id: 'account-notification-create-01',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Créame un aviso para recordarme llamar al banco mañana.',
    expectedTool: NOTIFICATION_CREATE,
  },
  {
    id: 'account-notification-create-02',
    moduleSlug: ACCOUNT,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Ponme una notificación en la bandeja que diga «Cita médica».',
    expectedTool: NOTIFICATION_CREATE,
  },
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
