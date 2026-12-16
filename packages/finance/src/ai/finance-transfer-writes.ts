import {
  AiCapabilityError,
  defineAiAction,
  type AiActionPreview,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { recycleBinEntryKey } from '../shared/domain/recycle-bin';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import { financePreview, previewList } from './finance-ai-preview';
import {
  appliedTransactionId,
  findTransaction,
  requireOwnedTransaction,
} from './finance-ai-targets';
import {
  groupBalanceLines,
  groupMovementExamples,
} from './finance-movement-preview';

const GROUP_INPUT = z
  .object({
    transactionId: z
      .string()
      .uuid()
      .describe(
        'Id de cualquiera de los movimientos de la transferencia o del pago de tarjeta, de finance_transaction_list.',
      ),
  })
  .strict();

const CONFIRM_RESULT_PROPERTIES: Record<string, JsonObject> = {
  transactionId: { type: 'string' },
  transferGroupId: { type: 'string' },
  status: { type: 'string' },
};

const DELETE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  transactionId: { type: 'string' },
  transferGroupId: { type: 'string' },
  deleted: { type: 'boolean' },
};

const RECYCLE_BIN_WARNING =
  'Los movimientos y lo que depende de ellos quedan en la papelera 30 días, así que se pueden restaurar.';
const MOVE_BALANCE_WARNING =
  'Al confirmar cambian los saldos que se muestran; se puede deshacer con la acción inversa.';

type GroupAction = 'confirm' | 'unconfirm' | 'delete';
type TransactionView = Awaited<ReturnType<FinanceFacade['getTransaction']>>;
type GroupLeg = { leg: TransactionView; transferGroupId: string };

/**
 * Las seis acciones sobre los movimientos de una transferencia o de un pago de
 * tarjeta. Todas llaman al mismo caso de uso de la ruta REST y siempre piden
 * confirmación.
 */
export function transferWriteDefinitions({
  facade,
}: {
  facade: FinanceFacade;
}): readonly AiCapabilityDefinition[] {
  return [
    groupDefinition({
      facade,
      id: 'finance_card_payment_confirm',
      action: 'confirm',
      title: 'Confirmar un pago de tarjeta',
      noun: 'del pago de tarjeta',
      description:
        'Confirma los movimientos pendientes de un pago de tarjeta propio, con el id de cualquiera de sus patas. Aplica el saldo a la cuenta y a la tarjeta; se deshace devolviéndolo a pendiente.',
    }),
    groupDefinition({
      facade,
      id: 'finance_card_payment_unconfirm',
      action: 'unconfirm',
      title: 'Devolver a pendiente un pago de tarjeta',
      noun: 'del pago de tarjeta',
      description:
        'Devuelve a pendiente los movimientos confirmados de un pago de tarjeta propio, con el id de cualquiera de sus patas. Revierte el saldo de la cuenta y de la tarjeta; se deshace confirmándolo otra vez.',
    }),
    groupDefinition({
      facade,
      id: 'finance_card_payment_delete',
      action: 'delete',
      title: 'Borrar un pago de tarjeta',
      noun: 'del pago de tarjeta',
      description:
        'Borra el pago de tarjeta completo, con sus dos movimientos, usando el mismo DELETE de la ruta REST. Si estaba confirmado, revierte el saldo; queda en la papelera y se deshace restaurándolo.',
    }),
    groupDefinition({
      facade,
      id: 'finance_transfer_confirm',
      action: 'confirm',
      title: 'Confirmar una transferencia',
      noun: 'de la transferencia',
      description:
        'Confirma los movimientos pendientes de una transferencia propia, con el id de cualquiera de sus patas. Aplica el saldo a origen y destino; se deshace devolviéndola a pendiente.',
    }),
    groupDefinition({
      facade,
      id: 'finance_transfer_unconfirm',
      action: 'unconfirm',
      title: 'Devolver a pendiente una transferencia',
      noun: 'de la transferencia',
      description:
        'Devuelve a pendiente los movimientos confirmados de una transferencia propia, con el id de cualquiera de sus patas. Revierte el saldo de origen y destino; se deshace confirmándola otra vez.',
    }),
    groupDefinition({
      facade,
      id: 'finance_transfer_delete',
      action: 'delete',
      title: 'Borrar una transferencia',
      noun: 'de la transferencia',
      description:
        'Borra la transferencia completa, con sus dos movimientos, usando el mismo DELETE de la ruta REST. Si estaba confirmada, revierte el saldo; queda en la papelera y se deshace restaurándola. Reversarla sigue siendo finance_transfer_reverse.',
    }),
  ];
}

function groupDefinition({
  facade,
  id,
  action,
  title,
  noun,
  description,
}: {
  facade: FinanceFacade;
  id: string;
  action: GroupAction;
  title: string;
  noun: string;
  description: string;
}): AiCapabilityDefinition {
  const outputSchema =
    action === 'delete'
      ? {
          type: 'object',
          properties: { ...DELETE_RESULT_PROPERTIES },
          required: Object.keys(DELETE_RESULT_PROPERTIES),
          additionalProperties: false,
        }
      : {
          type: 'object',
          properties: { ...CONFIRM_RESULT_PROPERTIES },
          required: Object.keys(CONFIRM_RESULT_PROPERTIES),
          additionalProperties: false,
        };
  return defineAiAction({
    id,
    moduleSlug: 'finance',
    title,
    version: 1,
    description,
    input: financeActionInput(GROUP_INPUT),
    outputSchema,
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeGroupAction({ facade, action, ctx, args }),
    undo:
      action === 'delete'
        ? restoreDeletedGroup({ facade })
        : inverseStatusAction({ facade, action }),
    undoCheck:
      action === 'delete'
        ? deletedGroupUndoCheck({ facade })
        : statusUndoCheck({
            facade,
            expectedStatus: action === 'confirm' ? 'CONFIRMED' : 'PENDING',
          }),
    preview: (ctx, args) =>
      previewGroupAction({ facade, action, noun, ctx, args }),
  });
}

async function resolveGroupLeg({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<GroupLeg> {
  const input = GROUP_INPUT.parse(args);
  const leg = await requireOwnedTransaction({
    facade,
    userId: ctx.userId,
    transactionId: input.transactionId,
  });
  if (!leg.transferGroupId) {
    throw new AiCapabilityError(
      'TRANSFER_NOT_FOUND',
      'The movement is not part of a transfer or card payment',
      { transactionId: input.transactionId },
    );
  }
  return { leg, transferGroupId: leg.transferGroupId };
}

function directionFor({
  action,
  leg,
}: {
  action: GroupAction;
  leg: TransactionView;
}): number {
  if (action === 'confirm') {
    return leg.status === 'CONFIRMED' ? 0 : 1;
  }
  return leg.status === 'CONFIRMED' ? -1 : 0;
}

async function previewGroupAction({
  facade,
  action,
  noun,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  action: GroupAction;
  noun: string;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const { leg } = await resolveGroupLeg({ facade, ctx, args });
  const direction = directionFor({ action, leg });
  const balance = await groupBalanceLines({
    facade,
    userId: ctx.userId,
    transaction: leg,
    direction,
  });
  const source = leg.accountName ?? leg.cardName ?? 'la cuenta';
  const destination =
    leg.transferToAccountName ?? leg.transferToCardName ?? 'el destino';
  const verb =
    action === 'confirm'
      ? 'Se confirman'
      : action === 'unconfirm'
        ? 'Se devuelven a pendiente'
        : 'Se borran';
  const changes = balance.parts.length ? `: ${previewList(balance.parts)}` : '';
  return financePreview({
    summary: `${verb} los 2 movimientos ${noun} de ${source} a ${destination}${changes}`,
    total: 2,
    examples: [...groupMovementExamples(leg), ...balance.examples],
    warnings:
      action === 'delete' ? [RECYCLE_BIN_WARNING] : [MOVE_BALANCE_WARNING],
  });
}

async function executeGroupAction({
  facade,
  action,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  action: GroupAction;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const { leg, transferGroupId } = await resolveGroupLeg({
    facade,
    ctx,
    args,
  });
  if (action === 'confirm') {
    await facade.confirmTransfer(ctx.userId, leg.id);
    return {
      transactionId: leg.id,
      transferGroupId,
      status: 'CONFIRMED',
    };
  }
  if (action === 'unconfirm') {
    await facade.unconfirmTransfer(ctx.userId, leg.id);
    return {
      transactionId: leg.id,
      transferGroupId,
      status: 'PENDING',
    };
  }
  await facade.deleteTransaction(ctx.userId, leg.id);
  return { transactionId: leg.id, transferGroupId, deleted: true };
}

function statusUndoCheck({
  facade,
  expectedStatus,
}: {
  facade: FinanceFacade;
  expectedStatus: string;
}): AiActionUndoCheck {
  return async (ctx, input: AiActionUndoInput) => {
    const current = await findTransaction({
      facade,
      userId: ctx.userId,
      transactionId: appliedTransactionId(input),
    });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    return current.status === expectedStatus ? null : 'UNDO_TARGET_CHANGED';
  };
}

function inverseStatusAction({
  facade,
  action,
}: {
  facade: FinanceFacade;
  action: 'confirm' | 'unconfirm';
}): AiActionUndoHandler {
  return async (ctx, input: AiActionUndoInput) => {
    const transactionId = appliedTransactionId(input);
    const transferGroupId = readGroupId(input);
    if (action === 'confirm') {
      await facade.unconfirmTransfer(ctx.userId, transactionId);
      return { transactionId, transferGroupId, status: 'PENDING' };
    }
    await facade.confirmTransfer(ctx.userId, transactionId);
    return { transactionId, transferGroupId, status: 'CONFIRMED' };
  };
}

function readGroupId(input: AiActionUndoInput): string {
  const fromResult = input.appliedResult?.transferGroupId;
  if (typeof fromResult === 'string' && fromResult) {
    return fromResult;
  }
  const fromPayload = input.payload.transferGroupId;
  if (typeof fromPayload === 'string' && fromPayload) {
    return fromPayload;
  }
  return '';
}

function deletedGroupUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input: AiActionUndoInput) => {
    let transferGroupId = readGroupId(input);
    if (!transferGroupId) {
      const current = await findTransaction({
        facade,
        userId: ctx.userId,
        transactionId: appliedTransactionId(input),
      });
      transferGroupId = current?.transferGroupId ?? '';
    }
    if (!transferGroupId) {
      return 'UNDO_TARGET_MISSING';
    }
    const pending = await facade.pendingDeletions(ctx.userId, [
      { kind: 'transaction', id: transferGroupId },
    ]);
    return pending.has(recycleBinEntryKey('transaction', transferGroupId))
      ? null
      : 'UNDO_TARGET_MISSING';
  };
}

function restoreDeletedGroup({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input: AiActionUndoInput) => {
    const transferGroupId = readGroupId(input);
    if (!transferGroupId) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        'The stored action has no transferGroupId',
        {},
      );
    }
    await facade.restoreEntity(ctx.userId, {
      kind: 'transaction',
      id: transferGroupId,
    });
    return { transferGroupId, restored: true };
  };
}
