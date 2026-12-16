import type { JsonObject } from '@personal-os/contracts';
import {
  AI_EVALUATION_INTENT,
  AI_EVALUATION_WORDING,
  type AiEvaluationCaseInput,
} from './agent-evaluation-case';
import {
  EVALUATION_ACCOUNT_ID,
  EVALUATION_BUDGET_ID,
  EVALUATION_CARD_ID,
  EVALUATION_CATEGORY_ID,
  EVALUATION_TRANSACTION_ID,
} from './agent-evaluation-scenario';
import {
  EVALUATION_RECEIVABLE_ID,
  EVALUATION_SAVINGS_GOAL_ID,
} from './agent-evaluation-scenario-planning';
import {
  EVALUATION_IMPORT_LINE_ID,
  EVALUATION_STATEMENT_IMPORT_ID,
} from './agent-evaluation-scenario-recycle-bin';
import {
  EVALUATION_INSTITUTION_ID,
  EVALUATION_MERCHANT_ID,
  EVALUATION_STATEMENT_ID,
  EVALUATION_SUBSCRIPTION_ID,
} from './agent-evaluation-scenario-subscriptions';

const MODULE_SLUG = 'finance';
const RECONCILIATION_ID = '96969696-9696-4696-8696-969696969696';
const IMPORT_REVIEW_ID = '97979797-9797-4797-8797-979797979797';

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

const { READ, WRITE } = AI_EVALUATION_INTENT;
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

type CoverageTool = {
  slug: string;
  tool: string;
  prompts: readonly [string, string];
  expectedArgs?: JsonObject;
};

const COVERAGE_TOOLS: readonly CoverageTool[] = [
  {
    slug: 'card-payment-confirm',
    tool: 'finance_card_payment_confirm',
    prompts: [
      'Confirma el pago de tarjeta que dejé pendiente.',
      'Ese pago a la Visa Popular ya se hizo; confírmalo.',
    ],
  },
  {
    slug: 'card-payment-unconfirm',
    tool: 'finance_card_payment_unconfirm',
    prompts: [
      'Devuelve a pendiente el pago de tarjeta de la Visa Popular.',
      'Quiero editar ese pago de tarjeta; pásalo a pendiente otra vez.',
    ],
  },
  {
    slug: 'card-payment-delete',
    tool: 'finance_card_payment_delete',
    prompts: [
      'Borra el pago de tarjeta de la Visa Popular.',
      'Elimina ese pago de tarjeta completo, con sus dos movimientos.',
    ],
  },
  {
    slug: 'transfer-confirm',
    tool: 'finance_transfer_confirm',
    prompts: [
      'Confirma la transferencia que dejé pendiente.',
      'La transferencia a Ahorros ya se hizo; confírmala.',
    ],
  },
  {
    slug: 'transfer-unconfirm',
    tool: 'finance_transfer_unconfirm',
    prompts: [
      'Devuelve a pendiente la transferencia entre Ahorros y Corriente.',
      'Necesito corregir esa transferencia; pásala a pendiente.',
    ],
  },
  {
    slug: 'transfer-delete',
    tool: 'finance_transfer_delete',
    prompts: [
      'Borra la transferencia entre Ahorros y Corriente.',
      'Elimina esa transferencia completa, con sus dos movimientos.',
    ],
  },
  {
    slug: 'transaction-unconfirm',
    tool: 'finance_transaction_unconfirm',
    prompts: [
      'Devuelve a pendiente el gasto del supermercado.',
      'Ese gasto de Supermercado Nacional lo tengo que editar; pásalo a pendiente.',
    ],
    expectedArgs: { transactionId: EVALUATION_TRANSACTION_ID.supermercado },
  },
  {
    slug: 'transaction-not-duplicate',
    tool: 'finance_transaction_not_duplicate',
    prompts: [
      'Quita la marca de posible duplicado del gasto del supermercado.',
      'Ese movimiento de Supermercado Nacional no es un duplicado.',
    ],
    expectedArgs: { transactionId: EVALUATION_TRANSACTION_ID.supermercado },
  },
  {
    slug: 'category-delete',
    tool: 'finance_category_delete',
    prompts: [
      'Borra la categoría Comida.',
      'Elimina la categoría de Comida; ya no la uso.',
    ],
    expectedArgs: { categoryId: EVALUATION_CATEGORY_ID.comida },
  },
  {
    slug: 'budget-delete',
    tool: 'finance_budget_delete',
    prompts: [
      'Borra el presupuesto de Comida de este mes.',
      'Elimina el presupuesto de Comida; no lo quiero más.',
    ],
    expectedArgs: { budgetId: EVALUATION_BUDGET_ID.comida },
  },
  {
    slug: 'merchant-delete',
    tool: 'finance_merchant_delete',
    prompts: [
      'Borra el comercio Supermercado Nacional.',
      'Elimina Supermercado Nacional de mis comercios.',
    ],
    expectedArgs: { merchantId: EVALUATION_MERCHANT_ID.supermercado },
  },
  {
    slug: 'receivable-delete',
    tool: 'finance_receivable_delete',
    prompts: [
      'Borra el cobro de Juan Pérez.',
      'Elimina el cobro que le registré a Juan Pérez.',
    ],
    expectedArgs: { receivableId: EVALUATION_RECEIVABLE_ID.juan },
  },
  {
    slug: 'receivable-credit-apply',
    tool: 'finance_receivable_credit_apply',
    prompts: [
      'Aplica el saldo a favor del cobro de Juan Pérez al de María Santos.',
      'Usa lo que Juan tiene a favor para abonar el cobro de María.',
    ],
  },
  {
    slug: 'savings-goal-delete',
    tool: 'finance_savings_goal_delete',
    prompts: [
      'Borra la meta Viaje a Japón.',
      'Elimina la meta del viaje a Japón; ya no la voy a usar.',
    ],
    expectedArgs: { savingsGoalId: EVALUATION_SAVINGS_GOAL_ID.viaje },
  },
  {
    slug: 'savings-goal-allocation-delete',
    tool: 'finance_savings_goal_allocation_delete',
    prompts: [
      'Quita el último aporte de la meta Viaje a Japón.',
      'Elimina esa asignación de la meta del viaje a Japón.',
    ],
  },
  {
    slug: 'card-balance-delete',
    tool: 'finance_card_balance_delete',
    prompts: [
      'Borra el saldo en DOP de la tarjeta Visa Popular.',
      'Elimina la moneda DOP guardada en la Visa Popular.',
    ],
    expectedArgs: { cardId: EVALUATION_CARD_ID.visa, currency: 'DOP' },
  },
];

/** Tanda 3 de cobertura: dos pedidos por cada acción nueva. */
export const COVERAGE_EVALUATION_CASES: readonly AiEvaluationCaseInput[] =
  COVERAGE_TOOLS.flatMap(({ slug, tool, prompts, expectedArgs }) => [
    {
      id: `coverage-${slug}-01`,
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: DIRECT,
      prompt: prompts[0],
      expectedTool: tool,
      ...(expectedArgs ? { expectedArgs: { ...expectedArgs } } : {}),
    },
    {
      id: `coverage-${slug}-02`,
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: COLLOQUIAL,
      prompt: prompts[1],
      expectedTool: tool,
    },
  ]);

/**
 * Lote 6 de paridad: cobertura del agente para importaciones, conciliaciones,
 * integridad y logos (#715).
 */
export const AGENT_COVERAGE_4_EVALUATION_CASES: readonly AiEvaluationCaseInput[] =
  [
    {
      id: 'coverage4-statement-import-get-01',
      moduleSlug: MODULE_SLUG,
      intent: READ,
      wording: DIRECT,
      prompt:
        '¿Cómo va la importación del estado de cuenta de la Visa Popular?',
      expectedTool: 'finance_statement_import_get',
      expectedArgs: { importId: EVALUATION_STATEMENT_IMPORT_ID.visa },
    },
    {
      id: 'coverage4-statement-import-get-02',
      moduleSlug: MODULE_SLUG,
      intent: READ,
      wording: COLLOQUIAL,
      prompt: 'Muéstrame las líneas que detectó el estado de cuenta que subí.',
      expectedTool: 'finance_statement_import_get',
      expectedArgs: { importId: EVALUATION_STATEMENT_IMPORT_ID.visa },
    },
    {
      id: 'coverage4-import-review-list-01',
      moduleSlug: MODULE_SLUG,
      intent: READ,
      wording: DIRECT,
      prompt: '¿Qué importaciones de correo tengo por revisar?',
      expectedTool: 'finance_import_review_list',
      expectedArgs: {},
    },
    {
      id: 'coverage4-import-review-list-02',
      moduleSlug: MODULE_SLUG,
      intent: READ,
      wording: COLLOQUIAL,
      prompt: 'Muéstrame los correos de movimientos que esperan una decisión.',
      expectedTool: 'finance_import_review_list',
      expectedArgs: {},
    },
    {
      id: 'coverage4-reconciliation-status-01',
      moduleSlug: MODULE_SLUG,
      intent: READ,
      wording: DIRECT,
      prompt: '¿Qué productos están conciliados en diciembre?',
      expectedTool: 'finance_reconciliation_status',
      expectedArgs: { month: '2026-12' },
    },
    {
      id: 'coverage4-reconciliation-status-02',
      moduleSlug: MODULE_SLUG,
      intent: READ,
      wording: COLLOQUIAL,
      prompt: 'Dime qué me falta conciliar este mes.',
      expectedTool: 'finance_reconciliation_status',
      expectedArgs: { month: '2026-12' },
    },
    {
      id: 'coverage4-reconciliation-list-01',
      moduleSlug: MODULE_SLUG,
      intent: READ,
      wording: DIRECT,
      prompt: 'Lista las conciliaciones de la cuenta Ahorros.',
      expectedTool: 'finance_reconciliation_list',
      expectedArgs: { accountId: EVALUATION_ACCOUNT_ID.ahorros },
    },
    {
      id: 'coverage4-reconciliation-list-02',
      moduleSlug: MODULE_SLUG,
      intent: READ,
      wording: COLLOQUIAL,
      prompt: 'Quiero ver el historial de conciliaciones de mi Visa Popular.',
      expectedTool: 'finance_reconciliation_list',
      expectedArgs: { cardId: EVALUATION_CARD_ID.visa },
    },
    {
      id: 'coverage4-reconciliation-get-01',
      moduleSlug: MODULE_SLUG,
      intent: READ,
      wording: DIRECT,
      prompt: '¿Qué ajustes tuvo esa conciliación?',
      expectedTool: 'finance_reconciliation_get',
      expectedArgs: { reconciliationId: RECONCILIATION_ID },
    },
    {
      id: 'coverage4-reconciliation-get-02',
      moduleSlug: MODULE_SLUG,
      intent: READ,
      wording: AMBIGUOUS,
      prompt: 'Detállame la conciliación de la cuenta.',
      expectedTool: 'finance_reconciliation_get',
      expectedArgs: { reconciliationId: RECONCILIATION_ID },
    },
    {
      id: 'coverage4-integrity-check-01',
      moduleSlug: MODULE_SLUG,
      intent: READ,
      wording: DIRECT,
      prompt: '¿Mis saldos cuadran?',
      expectedTool: 'finance_integrity_check',
      expectedArgs: {},
    },
    {
      id: 'coverage4-integrity-check-02',
      moduleSlug: MODULE_SLUG,
      intent: READ,
      wording: COLLOQUIAL,
      prompt: 'Revisa si hay algún saldo desviado en mis cuentas y tarjetas.',
      expectedTool: 'finance_integrity_check',
      expectedArgs: {},
    },
    {
      id: 'coverage4-brand-search-01',
      moduleSlug: MODULE_SLUG,
      intent: READ,
      wording: DIRECT,
      prompt: 'Busca la marca Netflix para su logo.',
      expectedTool: 'brand_search',
      expectedArgs: { query: 'Netflix' },
    },
    {
      id: 'coverage4-brand-search-02',
      moduleSlug: MODULE_SLUG,
      intent: READ,
      wording: COLLOQUIAL,
      prompt: '¿Qué dominio tiene la marca Uber?',
      expectedTool: 'brand_search',
      expectedArgs: { query: 'Uber' },
    },
    {
      id: 'coverage4-card-statement-import-01',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: DIRECT,
      prompt: 'Importa el estado de cuenta de la Visa Popular.',
      expectedTool: 'finance_card_statement_import',
      expectedArgs: { cardId: EVALUATION_CARD_ID.visa },
    },
    {
      id: 'coverage4-card-statement-import-02',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: COLLOQUIAL,
      prompt: 'Quiero subir el PDF del estado de cuenta de mi tarjeta.',
      expectedTool: 'finance_card_statement_import',
      expectedArgs: { cardId: EVALUATION_CARD_ID.visa },
    },
    {
      id: 'coverage4-account-statement-import-01',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: DIRECT,
      prompt: 'Importa el estado de cuenta de la cuenta Ahorros.',
      expectedTool: 'finance_account_statement_import',
      expectedArgs: { accountId: EVALUATION_ACCOUNT_ID.ahorros },
    },
    {
      id: 'coverage4-account-statement-import-02',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: COLLOQUIAL,
      prompt: 'Sube el PDF del estado de cuenta de mi cuenta de ahorros.',
      expectedTool: 'finance_account_statement_import',
      expectedArgs: { accountId: EVALUATION_ACCOUNT_ID.ahorros },
    },
    {
      id: 'coverage4-statement-line-update-01',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: DIRECT,
      prompt: 'Marca la línea del supermercado como enlazada al movimiento.',
      expectedTool: 'finance_statement_import_line_update',
      expectedArgs: {
        importId: EVALUATION_STATEMENT_IMPORT_ID.visa,
        lineId: EVALUATION_IMPORT_LINE_ID.supermercado,
        decision: 'MATCH',
      },
    },
    {
      id: 'coverage4-statement-line-update-02',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: COLLOQUIAL,
      prompt: 'Ignora la línea de Farmacia Carol de esa importación.',
      expectedTool: 'finance_statement_import_line_update',
      expectedArgs: {
        importId: EVALUATION_STATEMENT_IMPORT_ID.visa,
        lineId: EVALUATION_IMPORT_LINE_ID.farmacia,
        decision: 'IGNORE',
      },
    },
    {
      id: 'coverage4-statement-discard-01',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: DIRECT,
      prompt: 'Descarta la importación del estado de cuenta.',
      expectedTool: 'finance_statement_import_discard',
      expectedArgs: { importId: EVALUATION_STATEMENT_IMPORT_ID.visa },
    },
    {
      id: 'coverage4-statement-discard-02',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: COLLOQUIAL,
      prompt: 'Ya no quiero esa importación: bórrala.',
      expectedTool: 'finance_statement_import_discard',
      expectedArgs: { importId: EVALUATION_STATEMENT_IMPORT_ID.visa },
    },
    {
      id: 'coverage4-card-statement-update-01',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: DIRECT,
      prompt: 'Corrige el pago mínimo del estado de cuenta de la Visa Popular.',
      expectedTool: 'finance_card_statement_update',
      expectedArgs: {
        cardId: EVALUATION_CARD_ID.visa,
        statementId: EVALUATION_STATEMENT_ID.visa,
        minimumPayment: '2500.00',
      },
    },
    {
      id: 'coverage4-card-statement-update-02',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: COLLOQUIAL,
      prompt: 'Cambia el vencimiento de mi estado de cuenta de tarjeta.',
      expectedTool: 'finance_card_statement_update',
      expectedArgs: {
        cardId: EVALUATION_CARD_ID.visa,
        statementId: EVALUATION_STATEMENT_ID.visa,
        dueDate: '2027-01-05',
      },
    },
    {
      id: 'coverage4-import-review-resolve-01',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: DIRECT,
      prompt: 'Ponle fecha al movimiento del correo en revisión.',
      expectedTool: 'finance_import_review_resolve',
      expectedArgs: {
        importId: IMPORT_REVIEW_ID,
        action: 'SET_DATE',
        transactionDate: '2026-11-01T12:00:00.000Z',
      },
    },
    {
      id: 'coverage4-import-review-resolve-02',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: COLLOQUIAL,
      prompt: 'Ese import del correo no me sirve: descártalo.',
      expectedTool: 'finance_import_review_resolve',
      expectedArgs: {
        importId: IMPORT_REVIEW_ID,
        action: 'DISCARD',
        reason: 'No corresponde a un movimiento mío',
      },
    },
    {
      id: 'coverage4-reconciliation-delete-01',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: DIRECT,
      prompt: 'Borra la última conciliación de la cuenta Ahorros.',
      expectedTool: 'finance_reconciliation_delete',
      expectedArgs: { reconciliationId: RECONCILIATION_ID },
    },
    {
      id: 'coverage4-reconciliation-delete-02',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: COLLOQUIAL,
      prompt: 'Deshaz esa conciliación que acabo de hacer.',
      expectedTool: 'finance_reconciliation_delete',
      expectedArgs: { reconciliationId: RECONCILIATION_ID },
    },
    {
      id: 'coverage4-integrity-recalculate-01',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: DIRECT,
      prompt: 'Corrige el saldo desviado de la cuenta Ahorros.',
      expectedTool: 'finance_integrity_recalculate',
      expectedArgs: { accountId: EVALUATION_ACCOUNT_ID.ahorros },
    },
    {
      id: 'coverage4-integrity-recalculate-02',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: COLLOQUIAL,
      prompt: 'Recalcula el saldo de la Visa Popular en dólares.',
      expectedTool: 'finance_integrity_recalculate',
      expectedArgs: { cardId: EVALUATION_CARD_ID.visa, currency: 'USD' },
    },
    {
      id: 'coverage4-institution-logo-set-01',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: DIRECT,
      prompt: 'Ponle a Banco Popular el logo de la marca popular.com.do.',
      expectedTool: 'finance_institution_logo_set',
      expectedArgs: {
        institutionId: EVALUATION_INSTITUTION_ID.popular,
        domain: 'popular.com.do',
      },
    },
    {
      id: 'coverage4-institution-logo-set-02',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: COLLOQUIAL,
      prompt: 'Cámbiale el logo a mi banco por su marca.',
      expectedTool: 'finance_institution_logo_set',
      expectedArgs: {
        institutionId: EVALUATION_INSTITUTION_ID.popular,
        domain: 'popular.com.do',
      },
    },
    {
      id: 'coverage4-merchant-logo-set-01',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: DIRECT,
      prompt: 'Ponle a Uber el logo de la marca uber.com.',
      expectedTool: 'finance_merchant_logo_set',
      expectedArgs: {
        merchantId: EVALUATION_MERCHANT_ID.uber,
        domain: 'uber.com',
      },
    },
    {
      id: 'coverage4-merchant-logo-set-02',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: COLLOQUIAL,
      prompt: 'Quiero que Supermercado Nacional use su logo de marca.',
      expectedTool: 'finance_merchant_logo_set',
      expectedArgs: {
        merchantId: EVALUATION_MERCHANT_ID.supermercado,
        domain: 'supermercadosnacional.com',
      },
    },
    {
      id: 'coverage4-merchant-logo-delete-01',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: DIRECT,
      prompt: 'Quita el logo propio del comercio Uber.',
      expectedTool: 'finance_merchant_logo_delete',
      expectedArgs: { merchantId: EVALUATION_MERCHANT_ID.uber },
    },
    {
      id: 'coverage4-merchant-logo-delete-02',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: COLLOQUIAL,
      prompt: 'Bórrale la imagen que subí al comercio Supermercado Nacional.',
      expectedTool: 'finance_merchant_logo_delete',
      expectedArgs: { merchantId: EVALUATION_MERCHANT_ID.supermercado },
    },
    {
      id: 'coverage4-subscription-logo-set-01',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: DIRECT,
      prompt: 'Ponle a Netflix el logo de la marca netflix.com.',
      expectedTool: 'finance_subscription_logo_set',
      expectedArgs: {
        subscriptionId: EVALUATION_SUBSCRIPTION_ID.netflix,
        domain: 'netflix.com',
      },
    },
    {
      id: 'coverage4-subscription-logo-set-02',
      moduleSlug: MODULE_SLUG,
      intent: WRITE,
      wording: COLLOQUIAL,
      prompt: 'Cámbiale el logo a mi suscripción de Spotify por su marca.',
      expectedTool: 'finance_subscription_logo_set',
      expectedArgs: {
        subscriptionId: EVALUATION_SUBSCRIPTION_ID.spotify,
        domain: 'spotify.com',
      },
    },
  ];
