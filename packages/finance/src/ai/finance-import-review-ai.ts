import {
  BadRequestException,
  ConflictException,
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
import { IMPORT_REVIEW_ACTIONS } from '../signals/import-review-actions';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewDay,
  previewMoney,
} from './finance-ai-preview';
import { requireOwnedTransaction } from './finance-ai-targets';
import { asObject } from './finance-ai-views';

const MAX_DATE_CHARS = 40;

const LIST_INPUT = z.object({}).strict();

const RESOLVE_BASE_INPUT = z
  .object({
    importId: z
      .string()
      .uuid()
      .describe('Import de correo en revisión, de finance_import_review_list.'),
    action: z
      .enum(IMPORT_REVIEW_ACTIONS)
      .describe(
        'SET_DATE fija la fecha, SET_DESTINATION elige cuenta o tarjeta, LINK_REVERSAL enlaza el original, CONFIRM_CARD_PAYMENT confirma un pago de tarjeta y DISCARD descarta el import.',
      ),
    transactionDate: z
      .string()
      .max(MAX_DATE_CHARS)
      .refine((value) => !Number.isNaN(Date.parse(value)), 'Fecha inválida')
      .describe('Fecha de operación para SET_DATE, en ISO 8601.')
      .optional(),
    accountId: z
      .string()
      .uuid()
      .describe(
        'Cuenta de destino para SET_DESTINATION o cuenta de origen para CONFIRM_CARD_PAYMENT.',
      )
      .optional(),
    cardId: z
      .string()
      .uuid()
      .describe(
        'Tarjeta de destino para SET_DESTINATION o tarjeta pagada para CONFIRM_CARD_PAYMENT.',
      )
      .optional(),
    originalTransactionId: z
      .string()
      .uuid()
      .describe('Movimiento original para LINK_REVERSAL.')
      .optional(),
    reason: z
      .string()
      .trim()
      .max(500)
      .describe('Motivo obligatorio para DISCARD.')
      .optional(),
  })
  .strict();

const RESOLVE_INPUT = RESOLVE_BASE_INPUT.superRefine((value, ctx) => {
  requireFieldForAction({ value, ctx });
});

const LIST_PROPERTIES: Record<string, JsonObject> = {
  importId: { type: 'string' },
  signalId: { type: 'string' },
  sourceEmailMessageId: { type: 'string' },
  reviewReason: { type: ['string', 'null'] },
  candidate: { type: ['object', 'null'] },
  createdAt: { type: 'string' },
  updatedAt: { type: 'string' },
};

const RESOLVE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  importId: { type: 'string' },
  status: { type: 'string' },
  outcome: { type: 'string' },
  transactionId: { type: ['string', 'null'] },
  reviewReason: { type: ['string', 'null'] },
};

export function importReviewListDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_import_review_list',
    moduleSlug: 'finance',
    title: 'Ver los imports de correo por revisar',
    version: 1,
    description:
      'Devuelve los imports de correo que esperan una decisión humana, con su motivo de revisión y el candidato del movimiento. Úsala antes de fijar la fecha o el destino, enlazar el reverso o descartar uno.',
    input: financeActionInput(LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...LIST_PROPERTIES },
            required: Object.keys(LIST_PROPERTIES),
            additionalProperties: false,
          },
        },
      },
      required: ['items'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler: (ctx, args) =>
      executeImportReviewList({ facade, userId: ctx.userId, args }),
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.items)) {
        throw new Error('Finance import review list output is invalid');
      }
      return output;
    },
  });
}

export function importReviewResolveDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_import_review_resolve',
    moduleSlug: 'finance',
    title: 'Resolver un import de correo en revisión',
    version: 1,
    description:
      'Fija la fecha o el destino de un import de correo, enlaza el movimiento original de un reverso o lo descarta. Puede crear, enlazar o descartar movimientos, así que siempre pide confirmación y no se puede deshacer.',
    input: financeActionInput(RESOLVE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...RESOLVE_RESULT_PROPERTIES },
      required: Object.keys(RESOLVE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeImportReviewResolve({ facade, ctx, args }),
    preview: (ctx, args) => previewImportReviewResolve({ facade, ctx, args }),
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.importId !== 'string' ||
        typeof output.outcome !== 'string'
      ) {
        throw new Error('Finance import review resolve output is invalid');
      }
      return output;
    },
  });
}

type ResolveInput = z.infer<typeof RESOLVE_BASE_INPUT>;
type ReviewItem = Awaited<ReturnType<FinanceFacade['getImportReview']>>;

function requireFieldForAction({
  value,
  ctx,
}: {
  value: ResolveInput;
  ctx: z.RefinementCtx;
}): void {
  if (value.action === 'SET_DATE' && !value.transactionDate) {
    ctx.addIssue({
      code: 'custom',
      path: ['transactionDate'],
      message: 'SET_DATE requiere transactionDate',
    });
  }
  if (value.action === 'SET_DESTINATION' && !value.accountId && !value.cardId) {
    ctx.addIssue({
      code: 'custom',
      path: ['accountId'],
      message: 'SET_DESTINATION requiere accountId o cardId',
    });
  }
  if (value.action === 'LINK_REVERSAL' && !value.originalTransactionId) {
    ctx.addIssue({
      code: 'custom',
      path: ['originalTransactionId'],
      message: 'LINK_REVERSAL requiere originalTransactionId',
    });
  }
  if (value.action === 'DISCARD' && !value.reason?.trim()) {
    ctx.addIssue({
      code: 'custom',
      path: ['reason'],
      message: 'DISCARD requiere un motivo',
    });
  }
}

async function executeImportReviewList({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  LIST_INPUT.parse(args);
  const rows = await facade.listImportReview(userId);
  return {
    items: rows.map((row) => ({
      importId: row.id,
      signalId: row.signalId,
      sourceEmailMessageId: row.sourceEmailMessageId,
      reviewReason: row.reviewReason,
      candidate: asObject(row.candidate) ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    })),
  };
}

async function executeImportReviewResolve({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = RESOLVE_INPUT.parse(args);
  await requireReviewItem({
    facade,
    userId: ctx.userId,
    importId: input.importId,
  });
  await validateResolveTargets({ facade, ctx, input });
  try {
    const resolution = await facade.resolveImportReview(
      ctx.userId,
      input.importId,
      {
        action: input.action,
        ...(input.transactionDate
          ? { transactionDate: input.transactionDate }
          : {}),
        ...(input.accountId ? { accountId: input.accountId } : {}),
        ...(input.cardId ? { cardId: input.cardId } : {}),
        ...(input.originalTransactionId
          ? { originalTransactionId: input.originalTransactionId }
          : {}),
        ...(input.reason ? { reason: input.reason } : {}),
      },
    );
    return {
      importId: resolution.id,
      status: resolution.status,
      outcome: resolution.outcome,
      transactionId: resolution.transactionId,
      reviewReason: resolution.reviewReason,
    };
  } catch (error) {
    throw importReviewError(error);
  }
}

async function previewImportReviewResolve({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = RESOLVE_INPUT.parse(args);
  const item = await requireReviewItem({
    facade,
    userId: ctx.userId,
    importId: input.importId,
  });
  await validateResolveTargets({ facade, ctx, input });
  const movement = candidateExample(item.candidate);
  const { summary, examples } = await resolvePreviewCopy({
    facade,
    ctx,
    input,
    movement,
  });
  return financePreview({
    summary,
    total: 1,
    examples,
    warnings: [IRREVERSIBLE_WARNING],
  });
}

async function resolvePreviewCopy({
  facade,
  ctx,
  input,
  movement,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  input: ResolveInput;
  movement: { label: string; detail: string };
}): Promise<{
  summary: string;
  examples: { label: string; detail?: string }[];
}> {
  if (input.action === 'SET_DATE') {
    return {
      summary: `Se fija la fecha ${previewDay(input.transactionDate ?? '')} y se procesa el movimiento del correo`,
      examples: [movement],
    };
  }
  if (input.action === 'SET_DESTINATION') {
    const destination = await destinationLabel({ facade, ctx, input });
    return {
      summary: `Se fija el destino ${destination} y se procesa el movimiento del correo`,
      examples: [movement],
    };
  }
  if (input.action === 'CONFIRM_CARD_PAYMENT') {
    const destination = await destinationLabel({ facade, ctx, input });
    return {
      summary: destination
        ? `Se confirma el pago de tarjeta con ${destination} y se procesa el movimiento del correo`
        : 'Se confirma el pago de tarjeta y se procesa el movimiento del correo',
      examples: [movement],
    };
  }
  if (input.action === 'LINK_REVERSAL') {
    const original = await requireOwnedTransaction({
      facade,
      userId: ctx.userId,
      transactionId: input.originalTransactionId ?? '',
    });
    return {
      summary: `Se enlaza el movimiento del correo con ${original.merchant ?? original.description ?? 'el movimiento original'} como su reverso`,
      examples: [
        movement,
        {
          label: 'Movimiento original',
          detail: `${previewMoney(original.amount, original.currency)} · ${previewDay(original.transactionDate)}`,
        },
      ],
    };
  }
  return {
    summary: 'Se descarta el import en revisión: no se crea ningún movimiento',
    examples: [movement],
  };
}

async function requireReviewItem({
  facade,
  userId,
  importId,
}: {
  facade: FinanceFacade;
  userId: string;
  importId: string;
}): Promise<ReviewItem> {
  try {
    return await facade.getImportReview(userId, importId);
  } catch (error) {
    if (error instanceof NotFoundException) {
      throw new AiCapabilityError(
        'IMPORT_REVIEW_NOT_FOUND',
        'Import review not found',
        { importId },
      );
    }
    if (error instanceof ConflictException) {
      throw new AiCapabilityError(
        'IMPORT_REVIEW_NOT_RESOLVABLE',
        error.message,
        { importId },
      );
    }
    throw error;
  }
}

async function validateResolveTargets({
  facade,
  ctx,
  input,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  input: ResolveInput;
}): Promise<void> {
  if (
    input.action === 'SET_DESTINATION' ||
    input.action === 'CONFIRM_CARD_PAYMENT'
  ) {
    if (input.accountId) {
      const account = await findAccount(facade, ctx.userId, input.accountId);
      if (!account) {
        throw new AiCapabilityError(
          'ACCOUNT_OR_CARD_NOT_FOUND',
          'Account not found',
          { accountId: input.accountId },
        );
      }
      if (account.type === 'CASH') {
        throw new AiCapabilityError(
          'CAPABILITY_INVALID_ARGUMENTS',
          'Cash accounts cannot be an import destination',
          { accountId: input.accountId },
        );
      }
    }
    if (input.cardId && !(await hasCard(facade, ctx.userId, input.cardId))) {
      throw new AiCapabilityError(
        'ACCOUNT_OR_CARD_NOT_FOUND',
        'Card not found',
        { cardId: input.cardId },
      );
    }
  }
  if (input.action === 'LINK_REVERSAL') {
    await requireOwnedTransaction({
      facade,
      userId: ctx.userId,
      transactionId: input.originalTransactionId ?? '',
    });
  }
}

async function findAccount(
  facade: FinanceFacade,
  userId: string,
  accountId: string,
): Promise<{ id: string; type: string } | null> {
  const accounts = await facade.listAccounts(userId);
  const account = accounts.find((candidate) => candidate.id === accountId);
  return account ? { id: account.id, type: account.type } : null;
}

async function hasCard(
  facade: FinanceFacade,
  userId: string,
  cardId: string,
): Promise<boolean> {
  const cards = await facade.listCards(userId);
  return cards.some((card) => card.id === cardId);
}

async function destinationLabel({
  facade,
  ctx,
  input,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  input: ResolveInput;
}): Promise<string> {
  const parts: string[] = [];
  if (input.accountId) {
    const account = (await facade.listAccounts(ctx.userId)).find(
      (candidate) => candidate.id === input.accountId,
    );
    parts.push(`la cuenta ${account?.name ?? input.accountId}`);
  }
  if (input.cardId) {
    const card = (await facade.listCards(ctx.userId)).find(
      (candidate) => candidate.id === input.cardId,
    );
    parts.push(`la tarjeta ${card?.name ?? input.cardId}`);
  }
  return parts.join(' y ');
}

function importReviewError(error: unknown): unknown {
  if (error instanceof AiCapabilityError) {
    return error;
  }
  if (
    error instanceof ConflictException ||
    error instanceof UnprocessableEntityException
  ) {
    return new AiCapabilityError(
      'IMPORT_REVIEW_NOT_RESOLVABLE',
      error.message,
      {},
    );
  }
  if (error instanceof NotFoundException) {
    return new AiCapabilityError(
      'IMPORT_REVIEW_NOT_FOUND',
      'Import review not found',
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

type CandidateTransaction = {
  amount: number | string | null;
  currency: string | null;
  transactionDate: string | null;
  direction: string | null;
  movementClass: string | null;
  description: string | null;
  merchant: string | null;
};

function candidateTransaction(candidate: unknown): CandidateTransaction {
  const root = asObject(candidate);
  const transaction = asObject(root?.transaction) ?? root;
  return {
    amount: amountOf(transaction?.amount),
    currency: stringOf(transaction?.currency),
    transactionDate: stringOf(transaction?.transactionDate),
    direction: stringOf(transaction?.direction),
    movementClass: stringOf(transaction?.movementClass),
    description:
      stringOf(transaction?.description) ?? stringOf(transaction?.merchant),
    merchant: stringOf(transaction?.merchant),
  };
}

function candidateExample(candidate: unknown): {
  label: string;
  detail: string;
} {
  const transaction = candidateTransaction(candidate);
  const label = transaction.description ?? 'Movimiento del correo';
  const amount =
    transaction.amount === null
      ? 'Importe sin dato'
      : previewMoney(
          typeof transaction.amount === 'number'
            ? transaction.amount.toFixed(2)
            : transaction.amount,
          transaction.currency ?? '',
        );
  const date = transaction.transactionDate
    ? previewDay(transaction.transactionDate)
    : 'sin fecha';
  return { label, detail: `${amount} · ${date}` };
}

function stringOf(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function amountOf(value: unknown): number | string | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    try {
      return toMoney(value).toFixed(2);
    } catch {
      return null;
    }
  }
  return null;
}
