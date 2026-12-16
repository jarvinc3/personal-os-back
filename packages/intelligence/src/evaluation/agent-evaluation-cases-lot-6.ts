import {
  AI_EVALUATION_INTENT,
  AI_EVALUATION_WORDING,
  type AiEvaluationCaseInput,
} from './agent-evaluation-case';

const MODULE_SLUG = 'finance';

const ACCOUNT_CREATE = 'finance_account_create';
const ACCOUNT_UPDATE = 'finance_account_update';
const CARD_CREATE = 'finance_card_create';
const CARD_UPDATE = 'finance_card_update';
const CARD_BALANCE_UPDATE = 'finance_card_balance_update';
const CARD_CREDIT_LIMIT_UPDATE = 'finance_card_credit_limit_update';
const CATEGORY_UPDATE = 'finance_category_update';
const INSTITUTION_CREATE = 'finance_institution_create';
const INSTITUTION_UPDATE = 'finance_institution_update';
const MERCHANT_UPDATE = 'finance_merchant_update';
const MERCHANT_DUPLICATE_RESTORE = 'finance_merchant_duplicate_restore';
const BUDGET_UPDATE = 'finance_budget_update';
const LOAN_CREATE = 'finance_loan_create';
const LOAN_UPDATE = 'finance_loan_update';
const RECEIVABLE_CREATE = 'finance_receivable_create';
const RECEIVABLE_UPDATE = 'finance_receivable_update';
const RECURRING_CREATE = 'finance_recurring_create';
const RECURRING_UPDATE = 'finance_recurring_update';
const SUBSCRIPTION_CREATE = 'finance_subscription_create';
const SUBSCRIPTION_UPDATE = 'finance_subscription_update';
const TRANSFER_UPDATE = 'finance_transfer_update';
const CARD_PAYMENT_UPDATE = 'finance_card_payment_update';

const { WRITE } = AI_EVALUATION_INTENT;
const { DIRECT, COLLOQUIAL, AMBIGUOUS } = AI_EVALUATION_WORDING;

/**
 * Tanda 2 de cobertura del agente (#713): crear y editar cuentas, tarjetas,
 * categorías, instituciones, comercios, presupuestos, préstamos, cobros,
 * recurrentes, suscripciones, transferencias y pagos de tarjeta.
 */
export const CREATE_EDIT_EVALUATION_CASES: readonly AiEvaluationCaseInput[] = [
  {
    id: 'create-edit-account-create-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Crea una cuenta de ahorro en Banco Popular que termina en 1234.',
    expectedTool: ACCOUNT_CREATE,
  },
  {
    id: 'create-edit-account-create-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Agrega mi cuenta de efectivo nueva.',
    expectedTool: ACCOUNT_CREATE,
  },
  {
    id: 'create-edit-account-update-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Cambia el nombre de mi cuenta Ahorro a Ahorro viaje.',
    expectedTool: ACCOUNT_UPDATE,
  },
  {
    id: 'create-edit-account-update-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Desactiva la cuenta que ya no uso.',
    expectedTool: ACCOUNT_UPDATE,
  },
  {
    id: 'create-edit-card-create-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Registra mi tarjeta de crédito Visa Oro terminada en 4242.',
    expectedTool: CARD_CREATE,
  },
  {
    id: 'create-edit-card-create-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Agrega mi tarjeta de débito del banco.',
    expectedTool: CARD_CREATE,
  },
  {
    id: 'create-edit-card-update-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Cambia el día de pago de mi tarjeta Visa Oro al 20.',
    expectedTool: CARD_UPDATE,
  },
  {
    id: 'create-edit-card-update-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: AMBIGUOUS,
    prompt: 'Ponle otro color a la tarjeta.',
    expectedTool: CARD_UPDATE,
  },
  {
    id: 'create-edit-card-balance-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Pon el saldo de mi tarjeta Visa Oro en 25000 pesos.',
    expectedTool: CARD_BALANCE_UPDATE,
  },
  {
    id: 'create-edit-card-balance-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Actualiza lo que debo en la tarjeta a 12,500.',
    expectedTool: CARD_BALANCE_UPDATE,
  },
  {
    id: 'create-edit-card-limit-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Sube el límite de mi tarjeta Visa Oro a 80,000 pesos.',
    expectedTool: CARD_CREDIT_LIMIT_UPDATE,
  },
  {
    id: 'create-edit-card-limit-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt:
      'Mi banco me subió el crédito de la tarjeta; anota el límite nuevo.',
    expectedTool: CARD_CREDIT_LIMIT_UPDATE,
  },
  {
    id: 'create-edit-category-update-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Renombra la categoría Súper a Supermercado.',
    expectedTool: CATEGORY_UPDATE,
  },
  {
    id: 'create-edit-category-update-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Cambia el color de la categoría Transporte.',
    expectedTool: CATEGORY_UPDATE,
  },
  {
    id: 'create-edit-institution-create-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Agrega el banco BHD con su dominio bhd.com.do.',
    expectedTool: INSTITUTION_CREATE,
  },
  {
    id: 'create-edit-institution-create-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Necesito registrar una institución nueva en mis productos.',
    expectedTool: INSTITUTION_CREATE,
  },
  {
    id: 'create-edit-institution-update-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Cambia el nombre corto de Banco Popular a Popular.',
    expectedTool: INSTITUTION_UPDATE,
  },
  {
    id: 'create-edit-institution-update-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Ponle el dominio de marca a mi institución.',
    expectedTool: INSTITUTION_UPDATE,
  },
  {
    id: 'create-edit-merchant-update-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Cambia la categoría del comercio Súper Nacional a Comida.',
    expectedTool: MERCHANT_UPDATE,
  },
  {
    id: 'create-edit-merchant-update-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Agrega el alias Supernacional a ese comercio.',
    expectedTool: MERCHANT_UPDATE,
  },
  {
    id: 'create-edit-duplicate-restore-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Ese par de comercios sí era el mismo; vuelve a sugerirlo.',
    expectedTool: MERCHANT_DUPLICATE_RESTORE,
  },
  {
    id: 'create-edit-duplicate-restore-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Deshaz el descarte del duplicado de comercios.',
    expectedTool: MERCHANT_DUPLICATE_RESTORE,
  },
  {
    id: 'create-edit-budget-update-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Cambia el umbral de aviso del presupuesto de Comida al 90%.',
    expectedTool: BUDGET_UPDATE,
  },
  {
    id: 'create-edit-budget-update-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt:
      'Quiero que el presupuesto de transporte también cuente las subcategorías.',
    expectedTool: BUDGET_UPDATE,
  },
  {
    id: 'create-edit-loan-create-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt:
      'Registra un préstamo de Banco Uno por 120,000 con cuotas de 8,500.',
    expectedTool: LOAN_CREATE,
  },
  {
    id: 'create-edit-loan-create-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Agrega el préstamo del carro que acabo de sacar.',
    expectedTool: LOAN_CREATE,
  },
  {
    id: 'create-edit-loan-update-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Corrige el saldo del préstamo del carro a 70,000.',
    expectedTool: LOAN_UPDATE,
  },
  {
    id: 'create-edit-loan-update-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Cambia la cuota del préstamo a 9,000.',
    expectedTool: LOAN_UPDATE,
  },
  {
    id: 'create-edit-receivable-create-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Anota que Carlos me debe 1,500 por un préstamo personal.',
    expectedTool: RECEIVABLE_CREATE,
  },
  {
    id: 'create-edit-receivable-create-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Registra el dinero que me debe mi hermano.',
    expectedTool: RECEIVABLE_CREATE,
  },
  {
    id: 'create-edit-receivable-update-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Cambia la fecha de cobro del cobro de Carlos al 15 de enero.',
    expectedTool: RECEIVABLE_UPDATE,
  },
  {
    id: 'create-edit-receivable-update-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'El cobro de Carlos subió a 2,000; actualízalo.',
    expectedTool: RECEIVABLE_UPDATE,
  },
  {
    id: 'create-edit-recurring-create-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Crea un pago recurrente de Spotify de 300 pesos cada 30 días.',
    expectedTool: RECURRING_CREATE,
  },
  {
    id: 'create-edit-recurring-create-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Agrega a mano el pago mensual del alquiler.',
    expectedTool: RECURRING_CREATE,
  },
  {
    id: 'create-edit-recurring-update-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Confirma el patrón recurrente de Spotify.',
    expectedTool: RECURRING_UPDATE,
  },
  {
    id: 'create-edit-recurring-update-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Ese cobro recurrente ya no es una suscripción; cámbiale el tipo.',
    expectedTool: RECURRING_UPDATE,
  },
  {
    id: 'create-edit-subscription-create-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Registra la suscripción de Netflix por 900 pesos al mes.',
    expectedTool: SUBSCRIPTION_CREATE,
  },
  {
    id: 'create-edit-subscription-create-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Agrega la suscripción nueva que acabo de contratar.',
    expectedTool: SUBSCRIPTION_CREATE,
  },
  {
    id: 'create-edit-subscription-update-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Sube el importe de la suscripción de Netflix a 1,000 pesos.',
    expectedTool: SUBSCRIPTION_UPDATE,
  },
  {
    id: 'create-edit-subscription-update-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Cambia la tarjeta con la que pago la suscripción.',
    expectedTool: SUBSCRIPTION_UPDATE,
  },
  {
    id: 'create-edit-transfer-update-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Cambia el importe de la transferencia pendiente de 1,000 a 1,500.',
    expectedTool: TRANSFER_UPDATE,
  },
  {
    id: 'create-edit-transfer-update-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'La transferencia que dejé pendiente va a la otra cuenta.',
    expectedTool: TRANSFER_UPDATE,
  },
  {
    id: 'create-edit-card-payment-update-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Corrige el importe del pago de tarjeta pendiente a 500 pesos.',
    expectedTool: CARD_PAYMENT_UPDATE,
  },
  {
    id: 'create-edit-card-payment-update-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Ponle otra descripción al pago de la tarjeta que está pendiente.',
    expectedTool: CARD_PAYMENT_UPDATE,
  },
];
