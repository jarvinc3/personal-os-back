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

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const REASON_MAX_CHARS = 200;

const WRITE_OFF_INPUT = z
  .object({
    receivableId: z
      .string()
      .uuid()
      .describe('Cobro incobrable, de finance_receivable_list.'),
    amount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Importe perdonado con dos decimales; si se omite, la deuda.')
      .optional(),
    reason: z
      .string()
      .trim()
      .min(1)
      .max(REASON_MAX_CHARS)
      .describe('Motivo de la baja, si el usuario lo dijo.')
      .optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.amount === undefined || toMoney(value.amount).greaterThan(0),
    'El importe debe ser mayor que cero',
  );

const WRITE_OFF_RESULT_PROPERTIES: Record<string, JsonObject> = {
  receivableId: { type: 'string' },
  debtorName: { type: 'string' },
  writtenOffAmount: { type: 'string' },
  reason: { type: ['string', 'null'] },
};

type Receivable = Awaited<ReturnType<FinanceFacade['getReceivable']>>;

/**
 * Castiga un cobro: perdona la deuda y lo cierra como incobrable. No mueve
 * dinero y no se puede deshacer.
 */
export function receivableWriteOffDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_receivable_write_off',
    moduleSlug: 'finance',
    title: 'Castigar un cobro',
    version: 1,
    description:
      'Da de baja un cobro incobrable y perdona lo que falta por cobrar, con el importe de la deuda o el que indiques. No mueve dinero ni crea un movimiento. No se puede deshacer, así que siempre pide confirmación.',
    input: financeActionInput(WRITE_OFF_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...WRITE_OFF_RESULT_PROPERTIES },
      required: Object.keys(WRITE_OFF_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeReceivableWriteOff({ facade, ctx, args }),
    preview: (ctx, args) => previewReceivableWriteOff({ facade, ctx, args }),
  });
}

async function executeReceivableWriteOff({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = WRITE_OFF_INPUT.parse(args);
  const { receivable, writtenOff } = await resolveWriteOff({
    facade,
    userId: ctx.userId,
    input,
  });
  await facade.writeOffReceivable(ctx.userId, receivable.id, {
    amount: toMoney(writtenOff).toNumber(),
    ...(input.reason ? { reason: input.reason } : {}),
  });
  return {
    receivableId: receivable.id,
    debtorName: receivable.debtorName,
    writtenOffAmount: writtenOff,
    reason: input.reason ?? null,
  };
}

async function previewReceivableWriteOff({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = WRITE_OFF_INPUT.parse(args);
  const { receivable, writtenOff } = await resolveWriteOff({
    facade,
    userId: ctx.userId,
    input,
  });
  return financePreview({
    summary: `Se castiga el cobro de ${receivable.debtorName} por ${previewMoney(writtenOff, receivable.currency)}: la deuda se perdona y el cobro queda cerrado`,
    total: 1,
    examples: [
      {
        label: receivable.debtorName,
        detail: `${previewMoney(writtenOff, receivable.currency)} de deuda`,
      },
    ],
    warnings: [IRREVERSIBLE_WARNING],
  });
}

/**
 * El cobro propio y lo que se perdona, ya validado. La vista previa y la
 * aplicación leen lo mismo, así que no pueden discrepar.
 */
async function resolveWriteOff({
  facade,
  userId,
  input,
}: {
  facade: FinanceFacade;
  userId: string;
  input: z.infer<typeof WRITE_OFF_INPUT>;
}): Promise<{ receivable: Receivable; writtenOff: string }> {
  const receivable = await requireOwnedReceivable({
    facade,
    userId,
    receivableId: input.receivableId,
  });
  const writtenOff = forgivenAmount({ receivable, amount: input.amount });
  assertForgivable({ receivable, writtenOff });
  return { receivable, writtenOff };
}

/** Lo que se perdona: el importe pedido o toda la deuda pendiente. */
function forgivenAmount({
  receivable,
  amount,
}: {
  receivable: Receivable;
  amount: string | undefined;
}): string {
  if (amount) {
    return toMoney(amount).toFixed(2);
  }
  return toMoney(receivable.amount)
    .minus(toMoney(receivable.paidAmount))
    .toFixed(2);
}

/**
 * Un cobro sin deuda pendiente no se castiga, y el importe no puede superar lo
 * que se debe: sería un perdón de dinero que nadie prestó.
 */
function assertForgivable({
  receivable,
  writtenOff,
}: {
  receivable: Receivable;
  writtenOff: string;
}): void {
  const outstanding = toMoney(receivable.amount).minus(
    toMoney(receivable.paidAmount),
  );
  if (outstanding.lessThanOrEqualTo(0)) {
    throw new AiCapabilityError(
      'RECEIVABLE_WRITE_OFF_INVALID',
      'The receivable has no debt left',
      { receivableId: receivable.id },
    );
  }
  if (toMoney(writtenOff).greaterThan(outstanding)) {
    throw new AiCapabilityError(
      'RECEIVABLE_WRITE_OFF_INVALID',
      'The write-off is larger than the outstanding debt',
      { receivableId: receivable.id },
    );
  }
}
