import type { JsonObject } from '@personal-os/contracts';
import {
  AI_EVALUATION_INTENT,
  AI_EVALUATION_WORDING,
  type AiEvaluationCaseInput,
} from './agent-evaluation-case';
import {
  EVALUATION_BUDGET_ID,
  EVALUATION_CARD_ID,
  EVALUATION_CATEGORY_ID,
  EVALUATION_TRANSACTION_ID,
} from './agent-evaluation-scenario';
import {
  EVALUATION_RECEIVABLE_ID,
  EVALUATION_SAVINGS_GOAL_ID,
} from './agent-evaluation-scenario-planning';
import { EVALUATION_MERCHANT_ID } from './agent-evaluation-scenario-subscriptions';

const MODULE_SLUG = 'finance';
const { WRITE } = AI_EVALUATION_INTENT;
const { DIRECT, COLLOQUIAL } = AI_EVALUATION_WORDING;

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
