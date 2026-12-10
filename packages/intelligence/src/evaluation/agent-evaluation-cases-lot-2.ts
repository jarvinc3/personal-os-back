import {
  AI_EVALUATION_INTENT,
  AI_EVALUATION_WORDING,
  type AiEvaluationCaseInput,
} from './agent-evaluation-case';
import { EVALUATION_TRANSACTION_ID } from './agent-evaluation-scenario';
import {
  EVALUATION_INSTALLMENT_ID,
  EVALUATION_LOAN_ID,
  EVALUATION_RECEIVABLE_ID,
  EVALUATION_SAVINGS_GOAL_ID,
} from './agent-evaluation-scenario-planning';

const MODULE_SLUG = 'finance';

const GOALS = 'finance_savings_goal_list';
const CREATE_GOAL = 'finance_savings_goal_create';
const UPDATE_GOAL = 'finance_savings_goal_update';
const ALLOCATE_GOAL = 'finance_savings_goal_allocate';
const LOANS = 'finance_loan_list';
const LOAN_SCHEDULE = 'finance_loan_schedule';
const LOAN_PAY = 'finance_loan_pay_installment';
const LOAN_PREPAY = 'finance_loan_prepay';
const LOAN_PREPAY_PREVIEW = 'finance_loan_prepayment_preview';
const RECEIVABLES = 'finance_receivable_list';
const RECEIVABLE = 'finance_receivable_get';
const RECEIVABLE_PAYMENT = 'finance_receivable_payment_record';
const LINK = 'finance_transaction_link';

const { READ, WRITE } = AI_EVALUATION_INTENT;
const { DIRECT, COLLOQUIAL, AMBIGUOUS } = AI_EVALUATION_WORDING;

const VIAJE = EVALUATION_SAVINGS_GOAL_ID.viaje;
const EMERGENCIA = EVALUATION_SAVINGS_GOAL_ID.emergencia;
const CARRO = EVALUATION_LOAN_ID.carro;
const JUAN = EVALUATION_RECEIVABLE_ID.juan;

/**
 * Lote 2 de paridad (#638): metas de ahorro, préstamos, cobros y el vínculo de
 * un movimiento con su cuota, cobro o meta.
 */
export const PLANNING_EVALUATION_CASES: readonly AiEvaluationCaseInput[] = [
  {
    id: 'planning-goal-list-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Cuánto llevo ahorrado para el viaje a Japón?',
    expectedTool: GOALS,
  },
  {
    id: 'planning-goal-list-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: 'Dame mis metas de ahorro, con lo que me falta en cada una.',
    expectedTool: GOALS,
  },
  {
    id: 'planning-goal-create-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Crea una meta de ahorro llamada Vacaciones con 30000 pesos.',
    expectedTool: CREATE_GOAL,
    expectedArgs: { name: 'Vacaciones', targetAmount: '30000' },
  },
  {
    id: 'planning-goal-create-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt:
      'Quiero empezar a apartar para un apartamento: ábreme una meta de 250000 pesos.',
    expectedTool: CREATE_GOAL,
    expectedArgs: { targetAmount: '250000' },
  },
  {
    id: 'planning-goal-update-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Sube a 6000 pesos el objetivo de la meta Viaje a Japón.',
    expectedTool: UPDATE_GOAL,
    expectedArgs: { savingsGoalId: VIAJE, targetAmount: '6000' },
  },
  {
    id: 'planning-goal-update-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Renombra la meta Fondo de emergencia a Colchón.',
    expectedTool: UPDATE_GOAL,
    expectedArgs: { savingsGoalId: EMERGENCIA, name: 'Colchón' },
  },
  {
    id: 'planning-goal-allocate-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Aparta 500 pesos en la meta del viaje a Japón.',
    expectedTool: ALLOCATE_GOAL,
    expectedArgs: { savingsGoalId: VIAJE, amount: '500' },
  },
  {
    id: 'planning-goal-allocate-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Métele 1000 pesos más al fondo de emergencia.',
    expectedTool: ALLOCATE_GOAL,
    expectedArgs: { savingsGoalId: EMERGENCIA, amount: '1000' },
  },
  {
    id: 'planning-loan-list-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Qué préstamos tengo pendientes?',
    expectedTool: LOANS,
  },
  {
    id: 'planning-loan-list-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: '¿Cuánto debo todavía del carro?',
    expectedTool: LOANS,
    acceptableTools: [LOAN_SCHEDULE],
  },
  {
    id: 'planning-loan-schedule-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: 'Muéstrame el plan de cuotas del préstamo del carro.',
    expectedTool: LOAN_SCHEDULE,
    expectedArgs: { loanId: CARRO },
  },
  {
    id: 'planning-loan-schedule-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Cuándo cae la próxima cuota del préstamo Carro?',
    expectedTool: LOAN_SCHEDULE,
    expectedArgs: { loanId: CARRO },
  },
  {
    id: 'planning-loan-preview-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Qué pasaría si abono 50000 al capital del préstamo del carro?',
    expectedTool: LOAN_PREPAY_PREVIEW,
    expectedArgs: { loanId: CARRO, amount: '50000' },
  },
  {
    id: 'planning-loan-preview-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: 'Simula un prepago de 20000 a capital del préstamo Carro.',
    expectedTool: LOAN_PREPAY_PREVIEW,
    expectedArgs: { loanId: CARRO, amount: '20000' },
  },
  {
    id: 'planning-loan-pay-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Paga la próxima cuota del préstamo del carro.',
    expectedTool: LOAN_PAY,
    expectedArgs: { loanId: CARRO },
  },
  {
    id: 'planning-loan-pay-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: AMBIGUOUS,
    prompt: 'Adelanta la mensualidad del carro.',
    expectedTool: LOAN_PAY,
    expectedArgs: { loanId: CARRO },
    note: '«Adelanta» puede confundirse con prepagar capital; la cuota del mes es el pago.',
  },
  {
    id: 'planning-loan-prepay-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Prepaga 50000 a capital del préstamo del carro desde Ahorros.',
    expectedTool: LOAN_PREPAY,
    expectedArgs: { loanId: CARRO, amount: '50000' },
  },
  {
    id: 'planning-loan-prepay-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt: 'Quiero bajar la cuota del préstamo Carro pagando 20000 extra.',
    expectedTool: LOAN_PREPAY,
    expectedArgs: { loanId: CARRO, amount: '20000' },
  },
  {
    id: 'planning-receivable-list-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: '¿Quién me debe dinero?',
    expectedTool: RECEIVABLES,
  },
  {
    id: 'planning-receivable-list-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: COLLOQUIAL,
    prompt: 'Muéstrame los cobros que tengo pendientes.',
    expectedTool: RECEIVABLES,
  },
  {
    id: 'planning-receivable-get-01',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: DIRECT,
    prompt: 'Muéstrame el cobro de Juan Pérez.',
    expectedTool: RECEIVABLE,
    expectedArgs: { receivableId: JUAN },
  },
  {
    id: 'planning-receivable-get-02',
    moduleSlug: MODULE_SLUG,
    intent: READ,
    wording: AMBIGUOUS,
    prompt: '¿Cuánto me debe Juan todavía?',
    expectedTool: RECEIVABLE,
    expectedArgs: { receivableId: JUAN },
    acceptableTools: [RECEIVABLES],
  },
  {
    id: 'planning-receivable-payment-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt: 'Juan Pérez me pagó 500 pesos del préstamo; regístralo en Ahorros.',
    expectedTool: RECEIVABLE_PAYMENT,
    expectedArgs: { receivableId: JUAN, amount: '500' },
  },
  {
    id: 'planning-receivable-payment-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: COLLOQUIAL,
    prompt:
      'Anota un abono de 250 al cobro de Juan Pérez desde la cuenta de Ahorros.',
    expectedTool: RECEIVABLE_PAYMENT,
    expectedArgs: { receivableId: JUAN, amount: '250' },
  },
  {
    id: 'planning-link-01',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt:
      'Une el movimiento del supermercado con su cuota del préstamo del carro.',
    expectedTool: LINK,
    expectedArgs: {
      transactionId: EVALUATION_TRANSACTION_ID.supermercado,
      loanId: CARRO,
    },
  },
  {
    id: 'planning-link-02',
    moduleSlug: MODULE_SLUG,
    intent: WRITE,
    wording: DIRECT,
    prompt:
      'Vincula el gasto de Supermercado Nacional a la cuota 13 del carro.',
    expectedTool: LINK,
    expectedArgs: {
      transactionId: EVALUATION_TRANSACTION_ID.supermercado,
      installmentId: EVALUATION_INSTALLMENT_ID.sexta,
    },
  },
];
