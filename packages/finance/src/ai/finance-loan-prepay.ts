import {
  AiCapabilityError,
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { isoDay } from '../shared/domain/local-day';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import { requireOwnedAccount, requireOwnedLoan } from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PREPAYMENT_MODES = ['REDUCE_TERM', 'REDUCE_INSTALLMENT'] as const;

const PREPAY_INPUT = z
  .object({
    loanId: z
      .string()
      .uuid()
      .describe('Id de un préstamo que devolvió finance_loan_list.'),
    amount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Capital a prepagar, con dos decimales y mayor que cero.'),
    accountId: z
      .string()
      .uuid()
      .describe('Cuenta de la que sale el dinero, de finance_account_list.'),
    mode: z
      .enum(PREPAYMENT_MODES)
      .describe(
        'REDUCE_TERM acorta el plazo; REDUCE_INSTALLMENT baja la cuota.',
      ),
    date: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Día del prepago (AAAA-MM-DD); si se omite, hoy.')
      .optional(),
    penaltyAmount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Penalidad, si la hay, con dos decimales.')
      .optional(),
    expectedNewBalance: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Saldo nuevo que mostró finance_loan_prepayment_preview.'),
    expectedTotalInstallments: z
      .number()
      .int()
      .min(1)
      .describe('Cuotas totales que mostró la vista previa.'),
    expectedInstallmentAmount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Cuota nueva que mostró la vista previa.'),
    expectedInterestRemaining: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Interés restante que mostró la vista previa.'),
    expectedNewEndDate: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Fecha de fin que mostró la vista previa.'),
  })
  .strict()
  .refine(
    (value) => toMoney(value.amount).greaterThan(0),
    'El importe debe ser mayor que cero',
  );

const PREPAY_RESULT_PROPERTIES: Record<string, JsonObject> = {
  loanId: { type: 'string' },
  prepaymentId: { type: 'string' },
  amount: { type: 'string' },
  penalty: { type: 'string' },
  mode: { type: 'string' },
  paidAt: { type: 'string' },
  transactionId: { type: ['string', 'null'] },
  currentBalance: { type: 'string' },
  totalInstallments: { type: 'number' },
  installmentAmount: { type: 'string' },
  newEndDate: { type: 'string' },
};

export function loanPrepayDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_loan_prepay',
    moduleSlug: 'finance',
    title: 'Prepagar capital de un préstamo',
    version: 1,
    description:
      'Paga capital de un préstamo propio y reconstruye el calendario. Antes llama finance_loan_prepayment_preview y copia sus números en expected*: la confirmación los muestra y, si el préstamo cambió, la acción se rechaza. Mueve dinero y no se puede deshacer, así que siempre pide confirmación.',
    input: financeActionInput(PREPAY_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...PREPAY_RESULT_PROPERTIES },
      required: Object.keys(PREPAY_RESULT_PROPERTIES),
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
        typeof output.prepaymentId !== 'string' ||
        typeof output.currentBalance !== 'string'
      ) {
        throw new Error('Finance loan prepayment output is invalid');
      }
      return output;
    },
  });
}

export async function executeLoanPrepay({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = PREPAY_INPUT.parse(args);
  await requireOwnedLoan({ facade, userId, loanId: input.loanId });
  await requireOwnedAccount({
    facade,
    userId,
    accountId: input.accountId,
  });
  await assertPreviewStillValid({ facade, userId, input });
  const prepayment = await facade.prepayLoan(userId, input.loanId, {
    amount: toMoney(input.amount).toNumber(),
    accountId: input.accountId,
    mode: input.mode,
    ...(input.date ? { date: input.date } : {}),
    ...(input.penaltyAmount
      ? { penaltyAmount: toMoney(input.penaltyAmount).toNumber() }
      : {}),
  });
  const lastInstallment = prepayment.schedulePreview.at(-1);
  const updatedLoan = prepayment.loan;
  if (!updatedLoan) {
    throw new Error('The loan disappeared after the prepayment');
  }
  return {
    loanId: input.loanId,
    prepaymentId: prepayment.prepayment.id,
    amount: moneyText(prepayment.prepayment.amount),
    penalty: moneyText(prepayment.prepayment.penalty),
    mode: prepayment.prepayment.mode,
    paidAt: prepayment.prepayment.paidAt.toISOString(),
    transactionId: prepayment.prepayment.transactionId,
    currentBalance: moneyText(updatedLoan.currentBalance),
    totalInstallments: updatedLoan.totalInstallments,
    installmentAmount: moneyText(updatedLoan.installmentAmount),
    newEndDate: lastInstallment
      ? isoDay(lastInstallment.dueDate)
      : isoDay(updatedLoan.nextDueDate),
  };
}

/**
 * El usuario confirmó la tarjeta con unos números. Si el préstamo cambió desde
 * la vista previa, el prepago confirmado dejaría de corresponder con lo visto.
 */
async function assertPreviewStillValid({
  facade,
  userId,
  input,
}: {
  facade: FinanceFacade;
  userId: string;
  input: z.infer<typeof PREPAY_INPUT>;
}): Promise<void> {
  const preview = await facade.previewLoanPrepayment(
    userId,
    input.loanId,
    toMoney(input.amount).toNumber(),
    input.mode,
  );
  const unchanged =
    toMoney(preview.newBalance).equals(toMoney(input.expectedNewBalance)) &&
    preview.totalInstallments === input.expectedTotalInstallments &&
    toMoney(preview.installmentAmount).equals(
      toMoney(input.expectedInstallmentAmount),
    ) &&
    toMoney(preview.interestRemaining).equals(
      toMoney(input.expectedInterestRemaining),
    ) &&
    isoDay(preview.newEndDate) === input.expectedNewEndDate;
  if (unchanged) {
    return;
  }
  throw new AiCapabilityError(
    'LOAN_PREPAYMENT_CHANGED',
    'The loan changed since the preview',
    { loanId: input.loanId },
  );
}
