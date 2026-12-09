import {
  AiCapabilityError,
  defineAiAction,
  type AiActionHandler,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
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

const CONFIRM_INPUT = z
  .object({
    transactionId: z
      .string()
      .uuid()
      .describe('Id del movimiento pendiente, de finance_transaction_list.'),
  })
  .strict();

export function transactionConfirmDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_transaction_confirm',
    moduleSlug: 'finance',
    title: 'Confirmar un movimiento pendiente',
    version: 1,
    description:
      'Confirma un movimiento que estaba pendiente, así pasa a contar en el saldo y en los totales. Solo sirve con un movimiento PENDING; uno ya confirmado se rechaza. Se deshace devolviéndolo a pendiente.',
    input: financeActionInput(CONFIRM_INPUT),
    outputSchema: transactionViewSchema(),
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    undo,
    undoCheck,
    validateOutput: validateTransactionView,
  });
}

export async function executeTransactionConfirm({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { transactionId } = CONFIRM_INPUT.parse(args);
  const current = await requireOwnedTransaction({
    facade,
    userId,
    transactionId,
  });
  if (current.status !== 'PENDING') {
    throw new AiCapabilityError(
      'TRANSACTION_NOT_PENDING',
      `Transaction ${transactionId} is ${current.status}, not PENDING`,
      { transactionId },
    );
  }
  const confirmed = await facade.confirmTransaction(userId, transactionId);
  const categoryNames = categoryNameMap(await facade.listCategories(userId));
  return transactionView({
    row: confirmed,
    categoryName: confirmed.categoryId
      ? (categoryNames.get(confirmed.categoryId) ?? null)
      : null,
  });
}

/** Deshacer solo procede mientras el movimiento siga confirmado. */
export function transactionConfirmUndoCheck({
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
    return current.status === 'CONFIRMED' ? null : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa: el movimiento vuelve a pendiente para poder editarlo. */
export function transactionConfirmUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const unconfirmed = await facade.unconfirmTransaction(
      ctx.userId,
      appliedTransactionId(input),
    );
    return { transactionId: unconfirmed.id, status: unconfirmed.status };
  };
}
