import {
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import { requireOwnedLoan } from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;

const PAY_INPUT = z
  .object({
    loanId: z
      .string()
      .uuid()
      .describe('Id de un préstamo que devolvió finance_loan_list.'),
    amount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Importe a pagar; si se omite, la cuota completa.')
      .optional(),
    accountId: z
      .string()
      .uuid()
      .describe(
        'Cuenta de la que sale el dinero; si se omite, la del préstamo.',
      )
      .optional(),
    excessAsPrepayment: z
      .boolean()
      .describe(
        'Si el importe supera la cuota, aplica la diferencia a capital.',
      )
      .optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.amount === undefined || toMoney(value.amount).greaterThan(0),
    'El importe debe ser mayor que cero',
  );

const BREAKDOWN_PROPERTIES: Record<string, JsonObject> = {
  lateFee: { type: 'string' },
  fees: { type: 'string' },
  insurance: { type: 'string' },
  interest: { type: 'string' },
  principal: { type: 'string' },
  applied: { type: 'string' },
};

const PAY_RESULT_PROPERTIES: Record<string, JsonObject> = {
  loanId: { type: 'string' },
  installmentNo: { type: 'number' },
  status: { type: 'string' },
  paidAmount: { type: 'string' },
  currentBalance: { type: 'string' },
  breakdown: {
    type: 'object',
    properties: { ...BREAKDOWN_PROPERTIES },
    required: Object.keys(BREAKDOWN_PROPERTIES),
    additionalProperties: false,
  },
};

export function loanPayInstallmentDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_loan_pay_installment',
    moduleSlug: 'finance',
    title: 'Pagar la próxima cuota de un préstamo',
    version: 1,
    description:
      'Paga la cuota impaga más antigua de un préstamo propio: registra el movimiento, baja el saldo y reparte capital e interés. Mueve dinero y no se puede deshacer, así que siempre pide confirmación al usuario.',
    input: financeActionInput(PAY_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...PAY_RESULT_PROPERTIES },
      required: Object.keys(PAY_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.installmentNo !== 'number' ||
        typeof output.paidAmount !== 'string'
      ) {
        throw new Error('Finance loan installment payment is invalid');
      }
      return output;
    },
  });
}

export async function executeLoanPayInstallment({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = PAY_INPUT.parse(args);
  await requireOwnedLoan({ facade, userId, loanId: input.loanId });
  const payment = await facade.payNextLoanInstallment(userId, input.loanId, {
    ...(input.amount ? { amount: toMoney(input.amount).toNumber() } : {}),
    ...(input.accountId ? { accountId: input.accountId } : {}),
    ...(input.excessAsPrepayment !== undefined
      ? { excessAsPrepayment: input.excessAsPrepayment }
      : {}),
  });
  return {
    loanId: input.loanId,
    installmentNo: payment.installmentNo,
    status: payment.status,
    paidAmount: moneyText(payment.paidAmount),
    currentBalance: moneyText(payment.currentBalance),
    breakdown: {
      lateFee: moneyText(payment.breakdown.lateFee),
      fees: moneyText(payment.breakdown.fees),
      insurance: moneyText(payment.breakdown.insurance),
      interest: moneyText(payment.breakdown.interest),
      principal: moneyText(payment.breakdown.principal),
      applied: moneyText(payment.breakdown.applied),
    },
  };
}
