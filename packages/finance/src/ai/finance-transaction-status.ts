import {
  AiCapabilityError,
  defineAiAction,
  type AiActionPreview,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import {
  TRANSACTION_EDITABILITY,
  transactionEditPolicy,
} from '../shared/domain/transaction-edit-policy';
import type { FinTransactionStatusValue } from '../shared/domain/transaction-status';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewList,
} from './finance-ai-preview';
import {
  appliedTransactionId,
  findTransaction,
  requireOwnedTransaction,
} from './finance-ai-targets';
import {
  categoryNameMap,
  transactionView,
  transactionViewSchema,
  validateTransactionView,
} from './finance-ai-views';
import {
  budgetProgressLines,
  movementExample,
  movementLabel,
  singleBalanceLines,
} from './finance-movement-preview';

const TRANSACTION_INPUT = z
  .object({
    transactionId: z
      .string()
      .uuid()
      .describe('Movimiento, de finance_transaction_list.'),
  })
  .strict();

const NOT_DUPLICATE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  transactionId: { type: 'string' },
  success: { type: 'boolean' },
};

const MOVE_WARNING =
  'Al devolverlo a pendiente cambian los saldos que se muestran; se puede deshacer confirmándolo otra vez.';

type TransactionView = Awaited<ReturnType<FinanceFacade['getTransaction']>>;

/** Devolver a pendiente y quitar la marca de duplicado de un movimiento. */
export function transactionStatusDefinitions({
  facade,
}: {
  facade: FinanceFacade;
}): readonly AiCapabilityDefinition[] {
  return [
    defineAiAction({
      id: 'finance_transaction_unconfirm',
      moduleSlug: 'finance',
      title: 'Devolver un movimiento a pendiente',
      version: 1,
      description:
        'Devuelve a pendiente un movimiento confirmado propio para editarlo: revierte su saldo y su gasto de presupuesto. Un movimiento de transferencia o ligado a una cuota, cobro o meta se rechaza. Se deshace confirmándolo otra vez.',
      input: financeActionInput(TRANSACTION_INPUT),
      outputSchema: transactionViewSchema(),
      effect: 'WRITE',
      actionPolicy: 'CONFIRM_REQUIRED',
      reversibility: 'REVERSIBLE',
      confirmation: ALWAYS_CONFIRM,
      handler: (ctx, args) =>
        executeTransactionUnconfirm({ facade, ctx, args }),
      preview: (ctx, args) =>
        previewTransactionUnconfirm({ facade, ctx, args }),
      undo: transactionUnconfirmUndo({ facade }),
      undoCheck: transactionUnconfirmUndoCheck({ facade }),
      validateOutput: validateTransactionView,
    }),
    defineAiAction({
      id: 'finance_transaction_not_duplicate',
      moduleSlug: 'finance',
      title: 'Quitar la marca de posible duplicado',
      version: 1,
      description:
        'Quita la marca de posible duplicado de un movimiento propio para que deje de proponerse como tal. El movimiento se conserva; no se puede deshacer, así que siempre pide confirmación.',
      input: financeActionInput(TRANSACTION_INPUT),
      outputSchema: {
        type: 'object',
        properties: { ...NOT_DUPLICATE_RESULT_PROPERTIES },
        required: Object.keys(NOT_DUPLICATE_RESULT_PROPERTIES),
        additionalProperties: false,
      },
      effect: 'WRITE',
      actionPolicy: 'CONFIRM_REQUIRED',
      reversibility: 'IRREVERSIBLE',
      confirmation: ALWAYS_CONFIRM,
      handler: (ctx, args) =>
        executeTransactionNotDuplicate({ facade, ctx, args }),
      preview: (ctx, args) =>
        previewTransactionNotDuplicate({ facade, ctx, args }),
    }),
  ];
}

/** Las mismas comprobaciones que `UnconfirmTransactionUseCase` antes de tocar
 * el dominio, con los códigos tipados que espera el agente. */
function assertUnconfirmable(transaction: TransactionView): void {
  if (transaction.transferGroupId) {
    throw new AiCapabilityError(
      'TRANSACTION_LINKED',
      'A transfer leg is unconfirmed with its transfer',
      { transactionId: transaction.id },
    );
  }
  const editability = transactionEditPolicy(
    transaction.status as FinTransactionStatusValue,
  ).editable;
  if (editability === TRANSACTION_EDITABILITY.NOTES) {
    throw new AiCapabilityError(
      'TRANSACTION_IMMUTABLE',
      `Transaction ${transaction.id} is ${transaction.status}`,
      { transactionId: transaction.id },
    );
  }
  if (
    editability === TRANSACTION_EDITABILITY.METADATA &&
    transaction.planningLink
  ) {
    throw new AiCapabilityError(
      'TRANSACTION_LINKED',
      'The movement is linked to a planning record',
      { transactionId: transaction.id },
    );
  }
}

async function executeTransactionUnconfirm({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const { transactionId } = TRANSACTION_INPUT.parse(args);
  const current = await requireOwnedTransaction({
    facade,
    userId: ctx.userId,
    transactionId,
  });
  assertUnconfirmable(current);
  const updated = await facade.unconfirmTransaction(ctx.userId, transactionId);
  const categoryNames = categoryNameMap(
    await facade.listCategories(ctx.userId),
  );
  return transactionView({
    row: updated,
    categoryName: updated.categoryId
      ? (categoryNames.get(updated.categoryId) ?? null)
      : null,
  });
}

async function previewTransactionUnconfirm({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const { transactionId } = TRANSACTION_INPUT.parse(args);
  const current = await requireOwnedTransaction({
    facade,
    userId: ctx.userId,
    transactionId,
  });
  assertUnconfirmable(current);
  const direction = current.status === 'CONFIRMED' ? -1 : 0;
  const balance = await singleBalanceLines({
    facade,
    userId: ctx.userId,
    transaction: current,
    direction,
  });
  const progress = await budgetProgressLines({
    facade,
    userId: ctx.userId,
    transaction: current,
    direction,
  });
  const changes = [...balance.parts, ...progress.parts];
  const clause = changes.length ? `: ${previewList(changes)}` : '';
  return financePreview({
    summary: `Se devuelve ${movementLabel(current)} a pendiente${clause}`,
    total: 1,
    examples: [
      movementExample(current),
      ...balance.examples,
      ...progress.examples,
    ],
    warnings: [MOVE_WARNING],
  });
}

function transactionUnconfirmUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const current = await findTransaction({
      facade,
      userId: ctx.userId,
      transactionId: appliedTransactionId(input),
    });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    return current.status === 'PENDING' ? null : 'UNDO_TARGET_CHANGED';
  };
}

function transactionUnconfirmUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const transactionId = appliedTransactionId(input);
    await facade.confirmTransaction(ctx.userId, transactionId);
    return { transactionId, status: 'CONFIRMED' };
  };
}

async function executeTransactionNotDuplicate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const { transactionId } = TRANSACTION_INPUT.parse(args);
  await requireOwnedTransaction({
    facade,
    userId: ctx.userId,
    transactionId,
  });
  await facade.markTransactionNotDuplicate(ctx.userId, transactionId);
  return { transactionId, success: true };
}

async function previewTransactionNotDuplicate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const { transactionId } = TRANSACTION_INPUT.parse(args);
  const current = await requireOwnedTransaction({
    facade,
    userId: ctx.userId,
    transactionId,
  });
  const label = movementLabel(current);
  const marked = current.possibleDuplicateOfId;
  return financePreview({
    summary: marked
      ? `Se quita la marca de posible duplicado de ${label}`
      : `${label} ya no está marcado como posible duplicado`,
    total: 1,
    examples: [movementExample(current)],
    warnings: [IRREVERSIBLE_WARNING],
  });
}
