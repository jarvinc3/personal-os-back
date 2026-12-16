import { BadRequestException, NotFoundException } from '@nestjs/common';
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
import type { IntegrityTarget } from '../integrity/infrastructure/integrity.repository';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewCount,
  previewMoney,
} from './finance-ai-preview';
import { asObject, textValue } from './finance-ai-views';

const CURRENCY_PATTERN = /^[A-Za-z]{3}$/;

const CHECK_INPUT = z
  .object({
    accountId: z
      .string()
      .uuid()
      .describe('Cuenta a revisar, de finance_account_list.')
      .optional(),
    cardId: z
      .string()
      .uuid()
      .describe('Tarjeta a revisar, de finance_card_list.')
      .optional(),
  })
  .strict()
  .refine(
    (value) => !(value.accountId && value.cardId),
    'Indica como máximo uno de accountId o cardId',
  );

const RECALCULATE_INPUT = z
  .object({
    accountId: z
      .string()
      .uuid()
      .describe('Cuenta a recalcular, de finance_account_list.')
      .optional(),
    cardId: z
      .string()
      .uuid()
      .describe('Tarjeta a recalcular, de finance_card_list.')
      .optional(),
    currency: z
      .string()
      .regex(CURRENCY_PATTERN)
      .describe('Moneda del saldo de la tarjeta; obligatoria con cardId.')
      .optional(),
  })
  .strict()
  .refine(
    (value) => Boolean(value.accountId) !== Boolean(value.cardId),
    'Indica exactamente uno de accountId o cardId',
  )
  .refine(
    (value) => !value.cardId || Boolean(value.currency),
    'El recálculo de una tarjeta requiere su moneda',
  );

const DRIFT_PROPERTIES: Record<string, JsonObject> = {
  id: { type: 'string' },
  accountId: { type: ['string', 'null'] },
  cardId: { type: ['string', 'null'] },
  currency: { type: 'string' },
  name: { type: ['string', 'null'] },
  storedBalance: { type: 'string' },
  expectedBalance: { type: 'string' },
  difference: { type: 'string' },
  detectedAt: { type: 'string' },
  resolvedAt: { type: ['string', 'null'] },
};

const CHECK_RESULT_PROPERTIES: Record<string, JsonObject> = {
  drifts: {
    type: 'array',
    items: {
      type: 'object',
      properties: { ...DRIFT_PROPERTIES },
      required: Object.keys(DRIFT_PROPERTIES),
      additionalProperties: false,
    },
  },
};

const RECALCULATE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  corrected: { type: 'boolean' },
  accountId: { type: ['string', 'null'] },
  cardId: { type: ['string', 'null'] },
  currency: { type: 'string' },
  balance: { type: 'string' },
};

export function integrityCheckDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_integrity_check',
    moduleSlug: 'finance',
    title: 'Comprobar la integridad de los saldos',
    version: 1,
    description:
      'Compara los saldos guardados de cuentas y tarjetas con sus movimientos confirmados y devuelve cada saldo desviado, con el valor guardado y el esperado. Sin filtros revisa todos los productos. Una lectura no pide confirmación.',
    input: financeActionInput(CHECK_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...CHECK_RESULT_PROPERTIES },
      required: Object.keys(CHECK_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler: (ctx, args) => executeIntegrityCheck({ facade, ctx, args }),
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.drifts)) {
        throw new Error('Finance integrity check output is invalid');
      }
      return output;
    },
  });
}

export function integrityRecalculateDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_integrity_recalculate',
    moduleSlug: 'finance',
    title: 'Corregir un saldo desviado',
    version: 1,
    description:
      'Recalcula el saldo guardado de una cuenta o tarjeta desde sus movimientos confirmados y corrige la diferencia. Mueve el saldo y no se puede deshacer, así que siempre pide confirmación.',
    input: financeActionInput(RECALCULATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...RECALCULATE_RESULT_PROPERTIES },
      required: Object.keys(RECALCULATE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeIntegrityRecalculate({ facade, ctx, args }),
    preview: (ctx, args) => previewIntegrityRecalculate({ facade, ctx, args }),
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.corrected !== 'boolean' ||
        typeof output.balance !== 'string'
      ) {
        throw new Error('Finance integrity recalculate output is invalid');
      }
      return output;
    },
  });
}

type CheckResult = Awaited<ReturnType<FinanceFacade['checkIntegrity']>>;
type RecalculateInput = z.infer<typeof RECALCULATE_INPUT>;

async function executeIntegrityCheck({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = CHECK_INPUT.parse(args);
  const result = await checkIntegrity({
    facade,
    ctx,
    target: checkTargetOf(input),
  });
  return { drifts: result.drifts.map(driftView) };
}

async function previewIntegrityRecalculate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = RECALCULATE_INPUT.parse(args);
  const target = recalculateTargetOf(input);
  const result = await checkIntegrity({ facade, ctx, target });
  const drifts = result.drifts.map(driftView);
  return financePreview({
    summary: integritySummary(drifts),
    total: drifts.length,
    examples: drifts.map((drift) => {
      const currency = textValue(drift.currency) ?? '';
      return {
        label: `${textValue(drift.name) ?? 'Producto'} (${currency})`,
        detail: `guardado ${previewMoney(textValue(drift.storedBalance) ?? '0.00', currency)} → recalculado ${previewMoney(textValue(drift.expectedBalance) ?? '0.00', currency)}`,
      };
    }),
    warnings: [IRREVERSIBLE_WARNING],
  });
}

function integritySummary(drifts: readonly JsonObject[]): string {
  if (drifts.length === 0) {
    return 'El saldo ya coincide con los movimientos; no hay nada que recalcular';
  }
  const first = drifts[0];
  return `Se recalcula el saldo de ${textValue(first.name) ?? 'el producto'}: ${previewCount(drifts.length, 'saldo desviado', 'saldos desviados')}`;
}

async function executeIntegrityRecalculate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = RECALCULATE_INPUT.parse(args);
  try {
    const result = await facade.recalculateIntegrity(
      ctx.userId,
      recalculateTargetOf(input),
    );
    return {
      corrected: result.corrected,
      accountId: result.accountId,
      cardId: result.cardId,
      currency: result.currency,
      balance: result.balance,
    };
  } catch (error) {
    throw integrityError(error);
  }
}

async function checkIntegrity({
  facade,
  ctx,
  target,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  target?: IntegrityTarget;
}): Promise<CheckResult> {
  try {
    return await facade.checkIntegrity(ctx.userId, target);
  } catch (error) {
    throw integrityError(error);
  }
}

function integrityError(error: unknown): unknown {
  if (error instanceof AiCapabilityError) {
    return error;
  }
  if (error instanceof NotFoundException) {
    return new AiCapabilityError(
      'ACCOUNT_OR_CARD_NOT_FOUND',
      error.message,
      {},
    );
  }
  if (error instanceof BadRequestException) {
    return new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      error.message,
      {},
    );
  }
  return error;
}

function checkTargetOf(
  input: z.infer<typeof CHECK_INPUT>,
): IntegrityTarget | undefined {
  if (input.accountId) {
    return { accountId: input.accountId };
  }
  if (input.cardId) {
    return { cardId: input.cardId };
  }
  return undefined;
}

function recalculateTargetOf(input: RecalculateInput): IntegrityTarget {
  if (input.accountId) {
    return { accountId: input.accountId };
  }
  return {
    cardId: input.cardId ?? '',
    currency: (input.currency ?? '').toUpperCase(),
  };
}

function driftView(drift: CheckResult['drifts'][number]): JsonObject {
  return {
    id: drift.id,
    accountId: drift.accountId,
    cardId: drift.cardId,
    currency: drift.currency,
    name: drift.name,
    storedBalance: drift.storedBalance,
    expectedBalance: drift.expectedBalance,
    difference: drift.difference,
    detectedAt: drift.detectedAt,
    resolvedAt: drift.resolvedAt,
  };
}
