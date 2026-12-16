import {
  defineAiAction,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import {
  RECONCILIATION_ADJUSTMENT_KINDS,
  type ReconciliationAdjustmentKind,
} from '../reconciliation/domain/reconciliation-adjustment';
import type { PreviewReconciliationDto } from '../reconciliation/presentation/dto/preview-reconciliation.dto';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewMoney,
} from './finance-ai-preview';

const MONEY_PATTERN = /^-?\d+(\.\d{1,2})?$/;
const NOTE_MAX_CHARS = 500;
const MAX_ADJUSTMENTS = 20;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const TARGET_INPUT = z
  .object({
    accountId: z
      .string()
      .uuid()
      .describe('Cuenta a conciliar, de finance_account_list.')
      .optional(),
    cardId: z
      .string()
      .uuid()
      .describe('Tarjeta a conciliar, de finance_card_list.')
      .optional(),
    currency: z
      .string()
      .regex(/^[A-Za-z]{3}$/)
      .describe('Moneda del saldo; si se omite, la del producto.')
      .optional(),
    asOfDate: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Día de corte (AAAA-MM-DD); si se omite, hoy.')
      .optional(),
    realBalance: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Saldo que muestra el banco, con dos decimales.'),
  })
  .strict()
  .refine(
    (value) => Boolean(value.accountId) !== Boolean(value.cardId),
    'Indica exactamente uno de accountId o cardId',
  );

const ADJUSTMENT_INPUT = z
  .object({
    kind: z
      .enum(RECONCILIATION_ADJUSTMENT_KINDS)
      .describe('Tipo del cargo que explica la diferencia.'),
    amount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Importe con signo y dos decimales: los cargos van negativos.'),
  })
  .strict();

const CREATE_INPUT = TARGET_INPUT.extend({
  adjustments: z
    .array(ADJUSTMENT_INPUT)
    .max(MAX_ADJUSTMENTS)
    .describe('Los ajustes que explican la diferencia; deben sumarla.')
    .optional(),
  note: z
    .string()
    .trim()
    .min(1)
    .max(NOTE_MAX_CHARS)
    .describe('Nota del cierre, si el usuario la dijo.')
    .optional(),
});

const PREVIEW_RESULT_PROPERTIES: Record<string, JsonObject> = {
  accountId: { type: ['string', 'null'] },
  cardId: { type: ['string', 'null'] },
  currency: { type: 'string' },
  name: { type: 'string' },
  appBalance: { type: 'string' },
  realBalance: { type: 'string' },
  difference: { type: 'string' },
  suggestedAdjustments: {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        kind: { type: 'string' },
        amount: { type: 'string' },
      },
      required: ['kind', 'amount'],
    },
  },
};

const CREATE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  reconciliationId: { type: 'string' },
  currency: { type: 'string' },
  difference: { type: 'string' },
  adjustments: { type: 'number' },
};

/** La lectura de la conciliación: la diferencia y los ajustes sugeridos. */
export function reconciliationPreviewDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_reconciliation_preview',
    moduleSlug: 'finance',
    title: 'Ver la conciliación de un producto',
    version: 1,
    description:
      'Compara el saldo de la app con el que muestra el banco y propone los ajustes que explican la diferencia. No crea nada: la lectura es para mostrarla antes de conciliar.',
    input: financeActionInput(TARGET_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...PREVIEW_RESULT_PROPERTIES },
      required: Object.keys(PREVIEW_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler: (ctx, args) => executeReconciliationPreview({ facade, ctx, args }),
  });
}

export function reconciliationCreateDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_reconciliation_apply',
    moduleSlug: 'finance',
    title: 'Conciliar un producto con ajustes',
    version: 1,
    description:
      'Cierra la conciliación de una cuenta o tarjeta con el saldo real del banco y crea los ajustes que suman la diferencia. Los ajustes son movimientos: no se pueden deshacer, así que siempre pide confirmación.',
    input: financeActionInput(CREATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...CREATE_RESULT_PROPERTIES },
      required: Object.keys(CREATE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeReconciliationCreate({ facade, ctx, args }),
    preview: (ctx, args) => previewReconciliationCreate({ facade, ctx, args }),
  });
}

async function executeReconciliationPreview({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = TARGET_INPUT.parse(args);
  const preview = await facade.previewReconciliation(
    ctx.userId,
    previewQuery(input),
  );
  return {
    accountId: preview.accountId,
    cardId: preview.cardId,
    currency: preview.currency,
    name: preview.name,
    appBalance: preview.appBalance,
    realBalance: preview.realBalance,
    difference: preview.difference,
    suggestedAdjustments: preview.suggestedAdjustments.map((adjustment) => ({
      kind: adjustment.kind,
      amount: adjustment.amount,
    })),
  };
}

async function previewReconciliationCreate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}) {
  const input = CREATE_INPUT.parse(args);
  const preview = await facade.previewReconciliation(
    ctx.userId,
    previewQuery(input),
  );
  const adjustments = input.adjustments ?? [];
  return financePreview({
    summary: `Se concilia ${preview.name} con ${previewMoney(preview.realBalance, preview.currency)} y ${adjustments.length === 1 ? 'un ajuste' : `${adjustments.length} ajustes`} por ${previewMoney(preview.difference, preview.currency)}`,
    total: 1 + adjustments.length,
    examples: [
      ...adjustments.map((adjustment) => ({
        label: ADJUSTMENT_LABEL[adjustment.kind],
        detail: previewMoney(adjustment.amount, preview.currency),
      })),
    ],
    warnings: [IRREVERSIBLE_WARNING],
  });
}

async function executeReconciliationCreate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = CREATE_INPUT.parse(args);
  const created = await facade.createReconciliation(ctx.userId, {
    ...reconciliationTarget(input),
    realBalance: toMoney(input.realBalance).toNumber(),
    ...(input.adjustments
      ? {
          adjustments: input.adjustments.map((adjustment) => ({
            kind: adjustment.kind,
            amount: toMoney(adjustment.amount).toNumber(),
          })),
        }
      : {}),
    ...(input.note ? { note: input.note } : {}),
  });
  return {
    reconciliationId: created.id,
    currency: created.currency,
    difference: created.difference,
    adjustments: created.adjustments.length,
  };
}

export const ADJUSTMENT_LABEL: Record<ReconciliationAdjustmentKind, string> = {
  IMPUESTO_DGII: 'Impuesto DGII',
  COMISION: 'Comisión',
  CARGO_PLASTICO: 'Cargo del plástico',
  INTERES: 'Interés',
  OTRO: 'Otro cargo bancario',
};

/** Lo que la lectura de la conciliación necesita: el producto y el saldo real. */
function previewQuery(input: {
  accountId?: string;
  cardId?: string;
  currency?: string;
  asOfDate?: string;
  realBalance: string;
}): PreviewReconciliationDto {
  return {
    ...reconciliationTarget(input),
    realBalance: toMoney(input.realBalance).toNumber(),
  };
}

/** El producto de la conciliación, con su moneda y su día de corte. */
function reconciliationTarget(input: {
  accountId?: string;
  cardId?: string;
  currency?: string;
  asOfDate?: string;
}): Omit<PreviewReconciliationDto, 'realBalance'> {
  return {
    ...(input.accountId ? { accountId: input.accountId } : {}),
    ...(input.cardId ? { cardId: input.cardId } : {}),
    ...(input.currency ? { currency: input.currency } : {}),
    ...(input.asOfDate ? { asOfDate: input.asOfDate } : {}),
  };
}
