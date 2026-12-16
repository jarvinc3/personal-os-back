import {
  AiCapabilityError,
  defineAiAction,
  type AiActionPreview,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewMoney,
} from './finance-ai-preview';
import { requireOwnedReceivable } from './finance-ai-targets';
import { moneyText } from './finance-ai-views';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const CLOSED_STATUSES = ['PAID', 'CANCELLED', 'WRITTEN_OFF'] as const;

const CREDIT_INPUT = z
  .object({
    receivableId: z
      .string()
      .uuid()
      .describe(
        'Cobro que tiene el saldo a favor, de finance_receivable_list.',
      ),
    targetReceivableId: z
      .string()
      .uuid()
      .describe('Cobro abierto al que se aplica el saldo a favor.'),
    amount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe(
        'Importe con dos decimales, mayor que cero; si se omite, todo el saldo a favor.',
      )
      .optional(),
    paidAt: z
      .string()
      .trim()
      .min(1)
      .refine(
        (value) => !Number.isNaN(Date.parse(value)),
        'La fecha del pago no es válida',
      )
      .describe('Día del pago (AAAA-MM-DD); si se omite, hoy.')
      .optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.amount === undefined || toMoney(value.amount).greaterThan(0),
    'El importe debe ser mayor que cero',
  );

const CREDIT_RESULT_PROPERTIES: Record<string, JsonObject> = {
  sourceReceivableId: { type: 'string' },
  targetReceivableId: { type: 'string' },
  amount: { type: 'string' },
  applied: { type: 'boolean' },
};

type ReceivableView = Awaited<ReturnType<FinanceFacade['getReceivable']>>;

type ResolvedCredit = {
  source: ReceivableView;
  target: ReceivableView;
  amount: ReturnType<typeof toMoney>;
};

/** Aplica el saldo a favor de un cobro a otro; no tiene deshacer. */
export function receivableCreditApplyDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_receivable_credit_apply',
    moduleSlug: 'finance',
    title: 'Aplicar el saldo a favor de un cobro a otro',
    version: 1,
    description:
      'Usa el saldo a favor de un cobro propio para abonar otro cobro abierto del mismo usuario. Registra el pago en el destino y reduce el saldo a favor del origen. No se puede deshacer, así que siempre pide confirmación.',
    input: financeActionInput(CREDIT_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...CREDIT_RESULT_PROPERTIES },
      required: Object.keys(CREDIT_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeReceivableCreditApply({ facade, ctx, args }),
    preview: (ctx, args) => previewReceivableCreditApply({ facade, ctx, args }),
  });
}

async function resolveCredit({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<ResolvedCredit> {
  const input = CREDIT_INPUT.parse(args);
  const source = await requireOwnedReceivable({
    facade,
    userId: ctx.userId,
    receivableId: input.receivableId,
  });
  const target = await requireOwnedReceivable({
    facade,
    userId: ctx.userId,
    receivableId: input.targetReceivableId,
  });
  const creditBalance = toMoney(source.creditBalance);
  const amount = input.amount ? toMoney(input.amount) : creditBalance;
  if (creditBalance.lessThanOrEqualTo(0) || amount.greaterThan(creditBalance)) {
    throw new AiCapabilityError(
      'RECEIVABLE_NOT_OPEN',
      'The source receivable has no enough credit balance',
      { receivableId: source.id, creditBalance: moneyText(creditBalance) },
    );
  }
  if (
    target.id === source.id ||
    (CLOSED_STATUSES as readonly string[]).includes(target.status)
  ) {
    throw new AiCapabilityError(
      'RECEIVABLE_NOT_OPEN',
      'The target receivable is closed or is the same',
      { receivableId: target.id, status: target.status },
    );
  }
  return { source, target, amount };
}

function targetProjection({
  target,
  amount,
}: {
  target: ReceivableView;
  amount: ReturnType<typeof toMoney>;
}): {
  paidBefore: string;
  paidAfter: string;
  outstandingBefore: string;
  outstandingAfter: string;
} {
  const paidBefore = toMoney(target.paidAmount);
  const total = toMoney(target.amount);
  const paidAfterRaw = paidBefore.plus(amount);
  const paidAfter = paidAfterRaw.greaterThan(total) ? total : paidAfterRaw;
  const outstandingBeforeRaw = total.minus(paidBefore);
  const outstandingBefore = outstandingBeforeRaw.isNegative()
    ? toMoney(0)
    : outstandingBeforeRaw;
  const outstandingAfterRaw = total.minus(paidAfter);
  const outstandingAfter = outstandingAfterRaw.isNegative()
    ? toMoney(0)
    : outstandingAfterRaw;
  return {
    paidBefore: paidBefore.toFixed(2),
    paidAfter: paidAfter.toFixed(2),
    outstandingBefore: outstandingBefore.toFixed(2),
    outstandingAfter: outstandingAfter.toFixed(2),
  };
}

async function previewReceivableCreditApply({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const { source, target, amount } = await resolveCredit({
    facade,
    ctx,
    args,
  });
  const sourceBefore = toMoney(source.creditBalance);
  const sourceAfter = sourceBefore.minus(amount);
  const targetState = targetProjection({ target, amount });
  return financePreview({
    summary: `Se aplica ${previewMoney(amount.toFixed(2), source.currency)} del saldo a favor de ${source.debtorName} al cobro de ${target.debtorName}; ${source.debtorName} queda con ${previewMoney(sourceAfter.toFixed(2), source.currency)} y ${target.debtorName} con ${previewMoney(targetState.outstandingAfter, target.currency)} pendiente`,
    total: 2,
    examples: [
      {
        label: source.debtorName,
        detail: `Saldo a favor ${previewMoney(sourceBefore.toFixed(2), source.currency)} → ${previewMoney(sourceAfter.toFixed(2), source.currency)}`,
      },
      {
        label: target.debtorName,
        detail: `Cobrado ${previewMoney(targetState.paidBefore, target.currency)} → ${previewMoney(targetState.paidAfter, target.currency)}; pendiente ${previewMoney(targetState.outstandingBefore, target.currency)} → ${previewMoney(targetState.outstandingAfter, target.currency)}`,
      },
    ],
    warnings: [IRREVERSIBLE_WARNING],
  });
}

async function executeReceivableCreditApply({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = CREDIT_INPUT.parse(args);
  const { source, target, amount } = await resolveCredit({
    facade,
    ctx,
    args,
  });
  await facade.applyReceivableCredit(ctx.userId, source.id, {
    targetReceivableId: target.id,
    ...(input.amount ? { amount: toMoney(input.amount).toNumber() } : {}),
    ...(input.paidAt ? { paidAt: input.paidAt } : {}),
  });
  return {
    sourceReceivableId: source.id,
    targetReceivableId: target.id,
    amount: moneyText(amount),
    applied: true,
  };
}
