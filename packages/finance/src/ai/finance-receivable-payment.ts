import {
  AiCapabilityError,
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { resolveLocalMoment } from '../shared/domain/local-day';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import {
  requireOwnedAccount,
  requireOwnedReceivable,
} from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';
import {
  RECEIVABLE_PAYMENT_VIEW_PROPERTIES,
  outstandingAmount,
  receivablePaymentView,
} from './finance-planning-views';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const NOTES_MAX_CHARS = 200;
const EXCESS_HANDLING = [
  'EXTRA_INCOME',
  'CREDIT_BALANCE',
  'APPLY_TO_RECEIVABLE',
] as const;

const PAYMENT_INPUT = z
  .object({
    receivableId: z
      .string()
      .uuid()
      .describe('Id de un cobro que devolvió finance_receivable_list.'),
    amount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Importe cobrado, con dos decimales y mayor que cero.'),
    accountId: z
      .string()
      .uuid()
      .describe('Cuenta en la que entró el dinero, de finance_account_list.'),
    paidAt: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Día del cobro (AAAA-MM-DD); si se omite, hoy.')
      .optional(),
    notes: z.string().trim().max(NOTES_MAX_CHARS).optional(),
    excessHandling: z
      .enum(EXCESS_HANDLING)
      .describe(
        'Qué hacer si el importe supera lo pendiente: ingreso extra, saldo a favor o aplicarlo a otro cobro.',
      )
      .optional(),
    targetReceivableId: z
      .string()
      .uuid()
      .describe('Cobro destino cuando excessHandling es APPLY_TO_RECEIVABLE.')
      .optional(),
  })
  .strict()
  .refine(
    (value) => toMoney(value.amount).greaterThan(0),
    'El importe debe ser mayor que cero',
  )
  .refine(
    (value) =>
      value.targetReceivableId === undefined ||
      value.excessHandling === 'APPLY_TO_RECEIVABLE',
    'targetReceivableId solo aplica con APPLY_TO_RECEIVABLE',
  )
  .refine(
    (value) =>
      value.excessHandling !== 'APPLY_TO_RECEIVABLE' ||
      Boolean(value.targetReceivableId),
    'APPLY_TO_RECEIVABLE necesita targetReceivableId',
  );

const PAYMENT_RESULT_PROPERTIES: Record<string, JsonObject> = {
  ...RECEIVABLE_PAYMENT_VIEW_PROPERTIES,
  outstanding: { type: 'string' },
};

export function receivablePaymentDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_receivable_payment_record',
    moduleSlug: 'finance',
    title: 'Registrar el pago de un cobro',
    version: 1,
    description:
      'Registra el dinero que el usuario cobró de una deuda y lo acredita en la cuenta indicada. Mueve dinero, siempre pide confirmación y no se puede deshacer. Si el importe supera lo pendiente, pregunta antes qué hacer con la diferencia.',
    input: financeActionInput(PAYMENT_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...PAYMENT_RESULT_PROPERTIES },
      required: Object.keys(PAYMENT_RESULT_PROPERTIES),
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
        typeof output.paymentId !== 'string' ||
        typeof output.outstanding !== 'string'
      ) {
        throw new Error('Finance receivable payment output is invalid');
      }
      return output;
    },
  });
}

export async function executeReceivablePayment({
  facade,
  userId,
  timeZone,
  now,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  timeZone: string;
  now: Date;
  args: unknown;
}): Promise<JsonObject> {
  const input = PAYMENT_INPUT.parse(args);
  const receivable = await requireOwnedReceivable({
    facade,
    userId,
    receivableId: input.receivableId,
  });
  await requireOwnedAccount({
    facade,
    userId,
    accountId: input.accountId,
  });
  const outstanding = outstandingAmount(receivable);
  assertExcessResolved({
    receivableId: receivable.id,
    outstanding,
    amount: input.amount,
    excessHandling: input.excessHandling,
  });
  if (input.targetReceivableId) {
    await requireOwnedReceivable({
      facade,
      userId,
      receivableId: input.targetReceivableId,
    });
  }
  const paidAt = resolveLocalMoment({
    timezone: timeZone,
    date: input.paidAt,
    now,
  });
  const payment = await facade.recordReceivablePayment(userId, receivable.id, {
    amount: toMoney(input.amount).toNumber(),
    accountId: input.accountId,
    paidAt: paidAt.toISOString(),
    ...(input.notes ? { notes: input.notes } : {}),
    ...(input.excessHandling ? { excessHandling: input.excessHandling } : {}),
    ...(input.targetReceivableId
      ? { targetReceivableId: input.targetReceivableId }
      : {}),
  });
  const updated = await facade.getReceivable(userId, receivable.id);
  return {
    ...receivablePaymentView(payment),
    outstanding: moneyText(outstandingAmount(updated)),
  };
}

/** La diferencia solo se acepta si el usuario eligió qué hacer con ella. */
function assertExcessResolved({
  receivableId,
  outstanding,
  amount,
  excessHandling,
}: {
  receivableId: string;
  outstanding: ReturnType<typeof outstandingAmount>;
  amount: string;
  excessHandling: string | undefined;
}): void {
  const excess = toMoney(amount).minus(outstanding);
  if (!excess.greaterThan(0) || excessHandling) {
    return;
  }
  throw new AiCapabilityError(
    'RECEIVABLE_EXCESS_UNRESOLVED',
    `The payment exceeds the outstanding amount by ${excess.toFixed(2)}`,
    {
      receivableId,
      outstanding: moneyText(outstanding),
      excess: excess.toFixed(2),
    },
  );
}
