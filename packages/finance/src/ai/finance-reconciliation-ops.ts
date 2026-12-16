import {
  BadRequestException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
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
import { sumMoney, toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewCount,
  previewMoney,
} from './finance-ai-preview';
import { withDomainNotFound } from './finance-ai-targets';
import { asObject, textValue } from './finance-ai-views';
import { ADJUSTMENT_LABEL } from './finance-reconciliation';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const DEFAULT_PAGE = 20;
const MAX_PAGE = 50;
const MAX_STATUS_ITEMS = 100;

const STATUS_INPUT = z
  .object({
    month: z
      .string()
      .regex(MONTH_PATTERN)
      .describe('Mes local en formato AAAA-MM.'),
  })
  .strict();

const LIST_INPUT = z
  .object({
    accountId: z
      .string()
      .uuid()
      .describe('Cuenta del historial, de finance_account_list.')
      .optional(),
    cardId: z
      .string()
      .uuid()
      .describe('Tarjeta del historial, de finance_card_list.')
      .optional(),
    cursor: z
      .string()
      .min(1)
      .describe('Cursor opaco de la página anterior.')
      .optional(),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE)
      .describe('Conciliaciones que quieres ver como máximo.')
      .optional(),
  })
  .strict()
  .refine(
    (value) => Boolean(value.accountId) !== Boolean(value.cardId),
    'Indica exactamente uno de accountId o cardId',
  );

const GET_INPUT = z
  .object({
    reconciliationId: z
      .string()
      .uuid()
      .describe('Conciliación, de finance_reconciliation_list.'),
  })
  .strict();

const DELETE_INPUT = GET_INPUT;

const ADJUSTMENT_PROPERTIES: Record<string, JsonObject> = {
  adjustmentId: { type: 'string' },
  kind: { type: 'string' },
  amount: { type: 'string' },
  transactionId: { type: 'string' },
};

const RECONCILIATION_PROPERTIES: Record<string, JsonObject> = {
  reconciliationId: { type: 'string' },
  accountId: { type: ['string', 'null'] },
  cardId: { type: ['string', 'null'] },
  currency: { type: 'string' },
  asOfDate: { type: 'string' },
  appBalance: { type: 'string' },
  realBalance: { type: 'string' },
  difference: { type: 'string' },
  note: { type: ['string', 'null'] },
  createdAt: { type: 'string' },
  adjustments: {
    type: 'array',
    items: {
      type: 'object',
      properties: { ...ADJUSTMENT_PROPERTIES },
      required: Object.keys(ADJUSTMENT_PROPERTIES),
      additionalProperties: false,
    },
  },
};

const STATUS_ITEM_PROPERTIES: Record<string, JsonObject> = {
  key: { type: 'string' },
  kind: { type: 'string' },
  accountId: { type: ['string', 'null'] },
  cardId: { type: ['string', 'null'] },
  currency: { type: 'string' },
  name: { type: 'string' },
  institutionName: { type: ['string', 'null'] },
  balance: { type: 'string' },
  reconciled: { type: 'boolean' },
  lastReconciledAt: { type: ['string', 'null'] },
};

const STATUS_RESULT_PROPERTIES: Record<string, JsonObject> = {
  month: { type: 'string' },
  items: {
    type: 'array',
    items: {
      type: 'object',
      properties: { ...STATUS_ITEM_PROPERTIES },
      required: Object.keys(STATUS_ITEM_PROPERTIES),
      additionalProperties: false,
    },
  },
  reconciledCount: { type: 'number' },
  pendingCount: { type: 'number' },
};

const LIST_RESULT_PROPERTIES: Record<string, JsonObject> = {
  items: {
    type: 'array',
    items: {
      type: 'object',
      properties: { ...RECONCILIATION_PROPERTIES },
      required: Object.keys(RECONCILIATION_PROPERTIES),
      additionalProperties: false,
    },
  },
  nextCursor: { type: ['string', 'null'] },
  hasMore: { type: 'boolean' },
};

const DELETE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  reconciliationId: { type: 'string' },
  deleted: { type: 'boolean' },
};

type ReconciliationView = Awaited<
  ReturnType<FinanceFacade['getReconciliation']>
>;

export function reconciliationStatusDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_reconciliation_status',
    moduleSlug: 'finance',
    title: 'Ver qué productos están conciliados en el mes',
    version: 1,
    description:
      'Devuelve los productos de Finanzas con su saldo y si están conciliados en el mes pedido, con cuántos están conciliados y cuántos pendientes. Úsala para responder qué falta conciliar.',
    input: financeActionInput(STATUS_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...STATUS_RESULT_PROPERTIES },
      required: Object.keys(STATUS_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler: (ctx, args) =>
      executeReconciliationStatus({ facade, userId: ctx.userId, args }),
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.items)) {
        throw new Error('Finance reconciliation status output is invalid');
      }
      return output;
    },
  });
}

export function reconciliationListDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_reconciliation_list',
    moduleSlug: 'finance',
    title: 'Ver el historial de conciliaciones',
    version: 1,
    description:
      'Devuelve las conciliaciones de una cuenta o tarjeta, de la más nueva a la más vieja, con su saldo, diferencia y ajustes. Indica exactamente uno de accountId o cardId.',
    input: financeActionInput(LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...LIST_RESULT_PROPERTIES },
      required: Object.keys(LIST_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler: (ctx, args) =>
      executeReconciliationList({ facade, userId: ctx.userId, args }),
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.items)) {
        throw new Error('Finance reconciliation list output is invalid');
      }
      return output;
    },
  });
}

export function reconciliationGetDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_reconciliation_get',
    moduleSlug: 'finance',
    title: 'Ver una conciliación',
    version: 1,
    description:
      'Devuelve una conciliación propia con su saldo de la app, el saldo real, la diferencia y los ajustes que creó.',
    input: financeActionInput(GET_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...RECONCILIATION_PROPERTIES },
      required: Object.keys(RECONCILIATION_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler: (ctx, args) =>
      executeReconciliationGet({ facade, userId: ctx.userId, args }),
    validateOutput: validateReconciliationView,
  });
}

export function reconciliationDeleteDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_reconciliation_delete',
    moduleSlug: 'finance',
    title: 'Borrar una conciliación',
    version: 1,
    description:
      'Borra la última conciliación de un producto: deshace sus ajustes de saldo y borra sus movimientos de ajuste. No se puede deshacer, así que siempre pide confirmación.',
    input: financeActionInput(DELETE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...DELETE_RESULT_PROPERTIES },
      required: Object.keys(DELETE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeReconciliationDelete({ facade, ctx, args }),
    preview: (ctx, args) => previewReconciliationDelete({ facade, ctx, args }),
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.reconciliationId !== 'string' ||
        typeof output.deleted !== 'boolean'
      ) {
        throw new Error('Finance reconciliation delete output is invalid');
      }
      return output;
    },
  });
}

async function executeReconciliationStatus({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = STATUS_INPUT.parse(args);
  const status = await facade.getReconciliationStatus(userId, input.month);
  return {
    month: status.month,
    items: status.items.slice(0, MAX_STATUS_ITEMS).map((item) => ({
      key: item.key,
      kind: item.kind,
      accountId: item.accountId,
      cardId: item.cardId,
      currency: item.currency,
      name: item.name,
      institutionName: item.institutionName,
      balance: item.balance,
      reconciled: item.reconciled,
      lastReconciledAt: item.lastReconciledAt,
    })),
    reconciledCount: status.reconciledCount,
    pendingCount: status.pendingCount,
  };
}

async function executeReconciliationList({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = LIST_INPUT.parse(args);
  try {
    const page = await facade.listReconciliations(userId, {
      ...(input.accountId ? { accountId: input.accountId } : {}),
      ...(input.cardId ? { cardId: input.cardId } : {}),
      ...(input.cursor ? { cursor: input.cursor } : {}),
      limit: input.limit ?? DEFAULT_PAGE,
    });
    return {
      items: page.items.map(reconciliationView),
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
    };
  } catch (error) {
    if (error instanceof BadRequestException) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        error.message,
        {},
      );
    }
    throw error;
  }
}

async function executeReconciliationGet({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = GET_INPUT.parse(args);
  const row = await requireReconciliation({
    facade,
    userId,
    reconciliationId: input.reconciliationId,
  });
  return reconciliationView(row);
}

async function executeReconciliationDelete({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = DELETE_INPUT.parse(args);
  await requireReconciliation({
    facade,
    userId: ctx.userId,
    reconciliationId: input.reconciliationId,
  });
  try {
    await facade.deleteReconciliation(ctx.userId, input.reconciliationId);
  } catch (error) {
    if (error instanceof NotFoundException) {
      throw new AiCapabilityError(
        'RECONCILIATION_NOT_FOUND',
        'Reconciliation not found',
        { reconciliationId: input.reconciliationId },
      );
    }
    if (error instanceof UnprocessableEntityException) {
      throw new AiCapabilityError('RECONCILIATION_NOT_LATEST', error.message, {
        reconciliationId: input.reconciliationId,
      });
    }
    throw error;
  }
  return { reconciliationId: input.reconciliationId, deleted: true };
}

async function previewReconciliationDelete({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = DELETE_INPUT.parse(args);
  const row = await requireReconciliation({
    facade,
    userId: ctx.userId,
    reconciliationId: input.reconciliationId,
  });
  const view = reconciliationView(row);
  const adjustments = Array.isArray(view.adjustments)
    ? (view.adjustments as JsonObject[])
    : [];
  const product = await reconciliationProduct({
    facade,
    userId: ctx.userId,
    view,
  });
  const currency = textValue(view.currency) ?? '';
  const asOfDate = textValue(view.asOfDate) ?? '';
  const adjustmentAmounts = adjustments.map(
    (adjustment) => textValue(adjustment.amount) ?? '0.00',
  );
  const balanceExample = balancePreviewExample({
    view,
    product,
    adjustments: adjustmentAmounts,
  });
  const adjustmentExamples = adjustments.map((adjustment) => {
    const kind = textValue(adjustment.kind) ?? '';
    const amount = textValue(adjustment.amount) ?? '0.00';
    return {
      label: ADJUSTMENT_LABEL[kind as keyof typeof ADJUSTMENT_LABEL] ?? kind,
      detail: previewMoney(amount, currency),
    };
  });
  const name = product?.name ?? 'el producto';
  const summary = balanceExample
    ? `Se borra la conciliación de ${name} del ${asOfDate}: se deshacen ${previewCount(adjustments.length, 'ajuste', 'ajustes')} y el saldo pasa de ${balanceExample.before} a ${balanceExample.after}`
    : `Se borra la conciliación de ${name} del ${asOfDate} y se deshacen ${previewCount(adjustments.length, 'ajuste', 'ajustes')}`;
  return financePreview({
    summary,
    total: 1 + adjustments.length,
    examples: [
      ...(balanceExample
        ? [
            {
              label: `Saldo de ${name}`,
              detail: `${balanceExample.before} → ${balanceExample.after}`,
            },
          ]
        : []),
      ...adjustmentExamples,
    ],
    warnings: [IRREVERSIBLE_WARNING],
  });
}

async function requireReconciliation({
  facade,
  userId,
  reconciliationId,
}: {
  facade: FinanceFacade;
  userId: string;
  reconciliationId: string;
}): Promise<ReconciliationView> {
  return withDomainNotFound({
    code: 'RECONCILIATION_NOT_FOUND',
    run: () => facade.getReconciliation(userId, reconciliationId),
  });
}

function reconciliationView(row: ReconciliationView): JsonObject {
  return {
    reconciliationId: row.id,
    accountId: row.accountId,
    cardId: row.cardId,
    currency: row.currency,
    asOfDate: row.asOfDate,
    appBalance: row.appBalance,
    realBalance: row.realBalance,
    difference: row.difference,
    note: row.note,
    createdAt: row.createdAt,
    adjustments: row.adjustments.map((adjustment) => ({
      adjustmentId: adjustment.id,
      kind: adjustment.kind,
      amount: adjustment.amount,
      transactionId: adjustment.transactionId,
    })),
  };
}

function validateReconciliationView(value: unknown): JsonObject {
  const output = asObject(value);
  if (
    !output ||
    typeof output.reconciliationId !== 'string' ||
    !Array.isArray(output.adjustments)
  ) {
    throw new Error('Finance reconciliation output is invalid');
  }
  return output;
}

async function reconciliationProduct({
  facade,
  userId,
  view,
}: {
  facade: FinanceFacade;
  userId: string;
  view: JsonObject;
}): Promise<{ name: string; balance: string } | null> {
  if (typeof view.accountId === 'string') {
    const accounts = await facade.listAccounts(userId);
    const account = accounts.find(
      (candidate) => candidate.id === view.accountId,
    );
    return account ? { name: account.name, balance: account.balance } : null;
  }
  if (typeof view.cardId === 'string') {
    const cards = await facade.listCards(userId);
    const card = cards.find((candidate) => candidate.id === view.cardId);
    const balance = card?.balances.find(
      (candidate) => candidate.currency === view.currency,
    );
    return card && balance
      ? { name: card.name, balance: balance.balance }
      : null;
  }
  return null;
}

function balancePreviewExample({
  view,
  product,
  adjustments,
}: {
  view: JsonObject;
  product: { name: string; balance: string } | null;
  adjustments: readonly string[];
}): { before: string; after: string } | null {
  if (!product) {
    return null;
  }
  const currency = textValue(view.currency) ?? '';
  const before = toMoney(product.balance);
  const removed = sumMoney(adjustments);
  const after = before.minus(removed);
  return {
    before: previewMoney(before.toFixed(2), currency),
    after: previewMoney(after.toFixed(2), currency),
  };
}
