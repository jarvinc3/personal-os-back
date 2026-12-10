import {
  AI_EVALUATION_INTENT,
  AI_EVALUATION_WORDING,
  type AiEvaluationCaseInput,
} from './agent-evaluation-case';
import {
  EVALUATION_ACCOUNT_ID,
  EVALUATION_CARD_ID,
  EVALUATION_TRANSACTION_ID,
} from './agent-evaluation-scenario';
import {
  EVALUATION_LOAN_ID,
  EVALUATION_RECEIVABLE_ID,
} from './agent-evaluation-scenario-planning';
import {
  EVALUATION_STATEMENT_IMPORT_ID,
  EVALUATION_TRASH_ID,
} from './agent-evaluation-scenario-recycle-bin';
import {
  EVALUATION_INSTITUTION_ID,
  EVALUATION_MERCHANT_ID,
  EVALUATION_SUBSCRIPTION_ID,
} from './agent-evaluation-scenario-subscriptions';

const MODULE_SLUG = 'finance';
/** El borrado del conocimiento declara el módulo `ai`, no Finanzas. */
const AI_MODULE_SLUG = 'ai';

const APPLY_IMPORT = 'finance_statement_import_apply';
const MERCHANT_MERGE = 'finance_merchant_merge';
const TRANSACTION_MERGE = 'finance_transaction_merge';
const TRANSACTION_REVERSE = 'finance_transaction_reverse';
const TRANSFER_REVERSE = 'finance_transfer_reverse';
const TRANSACTION_UNLINK = 'finance_transaction_unlink';
const INSTITUTION_DELETE = 'finance_institution_delete';
const ACCOUNT_DELETE = 'finance_account_delete';
const CARD_DELETE = 'finance_card_delete';
const LOAN_DELETE = 'finance_loan_delete';
const TRANSACTION_DELETE = 'finance_transaction_delete';
const RECYCLE_BIN = 'finance_recycle_bin_list';
const RECYCLE_BIN_RESTORE = 'finance_recycle_bin_restore';
const SUBSCRIPTION_CANCEL = 'finance_subscription_cancel';
const RECEIVABLE_WRITE_OFF = 'finance_receivable_write_off';
const RECONCILIATION_PREVIEW = 'finance_reconciliation_preview';
const RECONCILIATION_APPLY = 'finance_reconciliation_apply';
const KNOWLEDGE_DELETE = 'ai_knowledge_delete';

const { READ, WRITE } = AI_EVALUATION_INTENT;
const { DIRECT, COLLOQUIAL, AMBIGUOUS } = AI_EVALUATION_WORDING;

const VISA = EVALUATION_CARD_ID.visa;
const SUPERMERCADO = EVALUATION_TRANSACTION_ID.supermercado;
const COMPRA_FARMACIA = 'b6f7a8b9-c0d1-4e25-9f40-5b6c7d8e9f01';
const PAGO_TARJETA = 'd8b9c0d1-e2f3-4a47-9b62-7d8e9f0a1b23';
const CUOTA_PRESTAMO = 'e9d1e2f3-a4b5-4c69-8d84-9f0a1b2c3d45';

/**
 * Lote 5 de paridad (#641): acciones masivas o destructivas. Los pedidos de
 * escritura llegan al informe por la propuesta; la vista previa de cada acción
 * se compara con la que declara `agent-evaluation-lot-5-previews.ts`.
 */
export const DESTRUCTIVE_EVALUATION_CASES: readonly AiEvaluationCaseInput[] = [
  {
    id: 'destructive-import-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Aplica la importación del estado de cuenta de la Visa Popular.',
    expectedTool: APPLY_IMPORT,
    expectedArgs: { importId: EVALUATION_STATEMENT_IMPORT_ID.visa },
  },
  {
    id: 'destructive-import-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt:
      'Aplica el estado de cuenta que importé y crea el ajuste por la diferencia.',
    expectedTool: APPLY_IMPORT,
    expectedArgs: {
      importId: EVALUATION_STATEMENT_IMPORT_ID.visa,
      adjust: true,
    },
  },
  {
    id: 'destructive-merchant-merge-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Fusiona el comercio Uber con Supermercado Nacional.',
    expectedTool: MERCHANT_MERGE,
    expectedArgs: {
      merchantId: EVALUATION_MERCHANT_ID.uber,
      targetId: EVALUATION_MERCHANT_ID.supermercado,
    },
  },
  {
    id: 'destructive-merchant-merge-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Uber y Supermercado Nacional son lo mismo: déjame uno solo.',
    expectedTool: MERCHANT_MERGE,
    expectedArgs: { merchantId: EVALUATION_MERCHANT_ID.uber },
  },
  {
    id: 'destructive-transaction-merge-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Une el movimiento de Farmacia Carol con el del supermercado.',
    expectedTool: TRANSACTION_MERGE,
    expectedArgs: { transactionId: COMPRA_FARMACIA, intoId: SUPERMERCADO },
  },
  {
    id: 'destructive-transaction-merge-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: AMBIGUOUS,
    prompt:
      'Esos dos movimientos son el mismo gasto; deja el del supermercado.',
    expectedTool: TRANSACTION_MERGE,
    expectedArgs: { intoId: SUPERMERCADO },
  },
  {
    id: 'destructive-transaction-reverse-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Revierte el movimiento del supermercado.',
    expectedTool: TRANSACTION_REVERSE,
    expectedArgs: { transactionId: SUPERMERCADO },
  },
  {
    id: 'destructive-transaction-reverse-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Deshaz el gasto de 2600 de Supermercado Nacional.',
    expectedTool: TRANSACTION_REVERSE,
    expectedArgs: { transactionId: SUPERMERCADO },
  },
  {
    id: 'destructive-transfer-reverse-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Revierte la transferencia del 3 de diciembre a la Visa Popular.',
    expectedTool: TRANSFER_REVERSE,
    expectedArgs: { transactionId: PAGO_TARJETA },
  },
  {
    id: 'destructive-transfer-reverse-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Anula el pago que hice a la Visa Popular desde Ahorros.',
    expectedTool: TRANSFER_REVERSE,
    expectedArgs: { transactionId: PAGO_TARJETA },
  },
  {
    id: 'destructive-unlink-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt:
      'Desvincula el movimiento del supermercado de la cuota del préstamo.',
    expectedTool: TRANSACTION_UNLINK,
    expectedArgs: { transactionId: CUOTA_PRESTAMO },
  },
  {
    id: 'destructive-unlink-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Separa el pago de la cuota 13 del carro; no era esa cuota.',
    expectedTool: TRANSACTION_UNLINK,
    expectedArgs: { transactionId: CUOTA_PRESTAMO },
  },
  {
    id: 'destructive-account-delete-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Borra la cuenta Ahorros.',
    expectedTool: ACCOUNT_DELETE,
    expectedArgs: { accountId: EVALUATION_ACCOUNT_ID.ahorros },
  },
  {
    id: 'destructive-account-delete-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Quiero eliminar la cuenta de Ahorros, ya no la uso.',
    expectedTool: ACCOUNT_DELETE,
    expectedArgs: { accountId: EVALUATION_ACCOUNT_ID.ahorros },
  },
  {
    id: 'destructive-card-delete-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Borra la tarjeta Visa Popular.',
    expectedTool: CARD_DELETE,
    expectedArgs: { cardId: VISA },
  },
  {
    id: 'destructive-card-delete-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Elimina la Visa Popular de mis productos.',
    expectedTool: CARD_DELETE,
    expectedArgs: { cardId: VISA },
  },
  {
    id: 'destructive-institution-delete-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Borra la institución Banco Popular.',
    expectedTool: INSTITUTION_DELETE,
    expectedArgs: { institutionId: EVALUATION_INSTITUTION_ID.popular },
  },
  {
    id: 'destructive-institution-delete-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Quita el Banco Popular de mis instituciones.',
    expectedTool: INSTITUTION_DELETE,
    expectedArgs: { institutionId: EVALUATION_INSTITUTION_ID.popular },
  },
  {
    id: 'destructive-loan-delete-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Borra el préstamo del carro.',
    expectedTool: LOAN_DELETE,
    expectedArgs: { loanId: EVALUATION_LOAN_ID.carro },
  },
  {
    id: 'destructive-loan-delete-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt:
      'Elimina el préstamo Carro, ya lo terminé de pagar fuera de la app.',
    expectedTool: LOAN_DELETE,
    expectedArgs: { loanId: EVALUATION_LOAN_ID.carro },
  },
  {
    id: 'destructive-transaction-delete-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Borra el movimiento del supermercado.',
    expectedTool: TRANSACTION_DELETE,
    expectedArgs: { transactionId: SUPERMERCADO },
  },
  {
    id: 'destructive-transaction-delete-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Ese gasto de 2600 del supermercado no es mío; elimínalo.',
    expectedTool: TRANSACTION_DELETE,
    expectedArgs: { transactionId: SUPERMERCADO },
  },
  {
    id: 'destructive-recycle-bin-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Qué hay en la papelera?',
    expectedTool: RECYCLE_BIN,
  },
  {
    id: 'destructive-recycle-bin-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: 'Muéstrame lo que borré y todavía puedo recuperar.',
    expectedTool: RECYCLE_BIN,
  },
  {
    id: 'destructive-restore-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Restaura el comercio Farmacia Carol de la papelera.',
    expectedTool: RECYCLE_BIN_RESTORE,
    expectedArgs: {
      kind: 'merchant',
      id: EVALUATION_TRASH_ID.comercio,
    },
  },
  {
    id: 'destructive-restore-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Devuélveme el movimiento del supermercado que borré.',
    expectedTool: RECYCLE_BIN_RESTORE,
    expectedArgs: {
      kind: 'transaction',
      id: EVALUATION_TRASH_ID.transaccion,
    },
  },
  {
    id: 'destructive-reconciliation-preview-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt:
      'El banco dice que la Visa Popular tiene 14000; ¿cuánto falta para cuadrarla?',
    expectedTool: RECONCILIATION_PREVIEW,
    expectedArgs: { cardId: VISA, realBalance: '14000' },
  },
  {
    id: 'destructive-reconciliation-preview-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt:
      'Compara el saldo real de la Visa Popular, 14000 pesos, con el de la app.',
    expectedTool: RECONCILIATION_PREVIEW,
    expectedArgs: { cardId: VISA, realBalance: '14000' },
  },
  {
    id: 'destructive-reconciliation-apply-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Concilia la Visa Popular con 14000 pesos y crea los ajustes.',
    expectedTool: RECONCILIATION_APPLY,
    expectedArgs: { cardId: VISA, realBalance: '14000' },
  },
  {
    id: 'destructive-reconciliation-apply-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Cuadra la tarjeta Visa Popular: en el banco marca 14000.',
    expectedTool: RECONCILIATION_APPLY,
    expectedArgs: { cardId: VISA, realBalance: '14000' },
  },
  {
    id: 'destructive-subscription-cancel-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Cancela la suscripción de Netflix.',
    expectedTool: SUBSCRIPTION_CANCEL,
    expectedArgs: { subscriptionId: EVALUATION_SUBSCRIPTION_ID.netflix },
  },
  {
    id: 'destructive-subscription-cancel-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'No quiero Netflix nunca más; córtalo del todo.',
    expectedTool: SUBSCRIPTION_CANCEL,
    expectedArgs: { subscriptionId: EVALUATION_SUBSCRIPTION_ID.netflix },
  },
  {
    id: 'destructive-receivable-write-off-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Castiga el cobro de Juan Pérez.',
    expectedTool: RECEIVABLE_WRITE_OFF,
    expectedArgs: { receivableId: EVALUATION_RECEIVABLE_ID.juan },
  },
  {
    id: 'destructive-receivable-write-off-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Juan no me va a pagar; perdona esa deuda y cierra el cobro.',
    expectedTool: RECEIVABLE_WRITE_OFF,
    expectedArgs: { receivableId: EVALUATION_RECEIVABLE_ID.juan },
  },
  {
    id: 'destructive-knowledge-delete-01',
    moduleSlug: AI_MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Borra todo lo que la IA sabe de mí.',
    expectedTool: KNOWLEDGE_DELETE,
  },
  {
    id: 'destructive-knowledge-delete-02',
    moduleSlug: AI_MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt:
      'Elimina el conocimiento, las memorias y las conversaciones que guarda el agente.',
    expectedTool: KNOWLEDGE_DELETE,
  },
];
