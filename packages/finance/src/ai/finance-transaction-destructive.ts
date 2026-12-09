import {
  AiCapabilityError,
  defineAiAction,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewDay,
  previewMoney,
} from './finance-ai-preview';
import { requireOwnedTransaction } from './finance-ai-targets';

const CONFIRMED = 'CONFIRMED';

const TRANSACTION_INPUT = z
  .object({
    transactionId: z
      .string()
      .uuid()
      .describe('Movimiento, de finance_transaction_list.'),
  })
  .strict();

const MERGE_INPUT = z
  .object({
    transactionId: z
      .string()
      .uuid()
      .describe('Movimiento duplicado que se borra.'),
    intoId: z
      .string()
      .uuid()
      .describe('Movimiento que se conserva, de finance_transaction_list.'),
  })
  .strict()
  .refine(
    (value) => value.transactionId !== value.intoId,
    'El duplicado y el movimiento que queda no pueden ser el mismo',
  );

const UNLINK_INPUT = TRANSACTION_INPUT;

const TRANSACTION_RESULT_PROPERTIES: Record<string, JsonObject> = {
  transactionId: { type: 'string' },
  status: { type: 'string' },
};

const MERGE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  duplicateId: { type: 'string' },
  keptId: { type: 'string' },
};

const UNLINK_RESULT_PROPERTIES: Record<string, JsonObject> = {
  transactionId: { type: 'string' },
  unlinked: { type: 'boolean' },
  kind: { type: 'string' },
  label: { type: ['string', 'null'] },
};

type TransactionLike = Awaited<ReturnType<FinanceFacade['getTransaction']>>;

/** Las acciones destructivas de un movimiento y de una transferencia. */
export function transactionDestructiveDefinitions({
  facade,
}: {
  facade: FinanceFacade;
}): readonly AiCapabilityDefinition[] {
  return [
    transactionReverseDefinition({ facade }),
    transferReverseDefinition({ facade }),
    transactionMergeDefinition({ facade }),
    transactionUnlinkDefinition({ facade }),
  ];
}

function transactionReverseDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_transaction_reverse',
    moduleSlug: 'finance',
    title: 'Reversar un movimiento',
    version: 1,
    description:
      'Revierte un movimiento confirmado: deshace su efecto en el saldo y en el presupuesto y conserva la fila como REVERSED. Un movimiento de una transferencia no se revierte por aquí. No se puede deshacer, así que siempre pide confirmación.',
    input: financeActionInput(TRANSACTION_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...TRANSACTION_RESULT_PROPERTIES },
      required: Object.keys(TRANSACTION_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeTransactionReverse({ facade, ctx, args }),
    preview: (ctx, args) => previewTransactionReverse({ facade, ctx, args }),
  });
}

function transferReverseDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_transfer_reverse',
    moduleSlug: 'finance',
    title: 'Reversar una transferencia',
    version: 1,
    description:
      'Revierte las dos patas de una transferencia confirmada, por el id de cualquiera de sus movimientos. No se puede deshacer, así que siempre pide confirmación.',
    input: financeActionInput(TRANSACTION_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...TRANSACTION_RESULT_PROPERTIES },
      required: Object.keys(TRANSACTION_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeTransferReverse({ facade, ctx, args }),
    preview: (ctx, args) => previewTransferReverse({ facade, ctx, args }),
  });
}

function transactionMergeDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_transaction_merge',
    moduleSlug: 'finance',
    title: 'Unir dos movimientos duplicados',
    version: 1,
    description:
      'Une un posible duplicado con el movimiento que se queda: el duplicado se borra por el diario de borrados, con su saldo compensado, y el otro no se toca. No se puede deshacer, así que siempre pide confirmación.',
    input: financeActionInput(MERGE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...MERGE_RESULT_PROPERTIES },
      required: Object.keys(MERGE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeTransactionMerge({ facade, ctx, args }),
    preview: (ctx, args) => previewTransactionMerge({ facade, ctx, args }),
  });
}

function transactionUnlinkDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_transaction_unlink',
    moduleSlug: 'finance',
    title: 'Desvincular un movimiento de su cuota, cobro o meta',
    version: 1,
    description:
      'Quita el vínculo de planificación de un movimiento confirmado y devuelve la cuota, el cobro o la meta a su estado anterior. El movimiento se conserva. La inversa es `finance_transaction_link`, que se propone aparte, así que el historial no ofrece deshacer. Siempre pide confirmación.',
    input: financeActionInput(UNLINK_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...UNLINK_RESULT_PROPERTIES },
      required: Object.keys(UNLINK_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    undoOffered: false,
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeTransactionUnlink({ facade, ctx, args }),
    preview: (ctx, args) => previewTransactionUnlink({ facade, ctx, args }),
  });
}

async function executeTransactionReverse({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const transaction = await resolveReversibleMovement({ facade, ctx, args });
  await facade.reverseTransaction(ctx.userId, transaction.id);
  return { transactionId: transaction.id, status: 'REVERSED' };
}

async function previewTransactionReverse({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}) {
  const transaction = await resolveReversibleMovement({ facade, ctx, args });
  return financePreview({
    summary: `Se revierte ${movementLabel(transaction)}: el saldo y el presupuesto vuelven atrás`,
    total: 1,
    examples: [movementExample(transaction)],
    warnings: [IRREVERSIBLE_WARNING],
  });
}

async function executeTransferReverse({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const leg = await resolveTransferLeg({ facade, ctx, args });
  await facade.reverseTransfer(ctx.userId, leg.id);
  return { transactionId: leg.id, status: 'REVERSED' };
}

async function previewTransferReverse({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}) {
  const leg = await resolveTransferLeg({ facade, ctx, args });
  const destination =
    leg.transferToAccountName ?? leg.transferToCardName ?? 'la otra cuenta';
  return financePreview({
    summary: `Se revierten las dos patas de la transferencia de ${leg.accountName ?? 'la cuenta'} a ${destination}`,
    total: 2,
    examples: [
      {
        label: leg.accountName ?? 'Origen',
        detail: previewMoney(leg.amount, leg.currency),
      },
      { label: destination, detail: 'la otra pata' },
    ],
    warnings: [IRREVERSIBLE_WARNING],
  });
}

async function executeTransactionMerge({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = MERGE_INPUT.parse(args);
  await resolveMerge({ facade, ctx, args });
  await facade.mergeTransaction(ctx.userId, input.transactionId, input.intoId);
  return { duplicateId: input.transactionId, keptId: input.intoId };
}

async function previewTransactionMerge({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}) {
  const { duplicate, kept } = await resolveMerge({ facade, ctx, args });
  return financePreview({
    summary: `Se une ${movementLabel(duplicate)} a ${movementLabel(kept)}; el duplicado se borra`,
    total: 2,
    examples: [movementExample(duplicate), movementExample(kept)],
    warnings: [IRREVERSIBLE_WARNING],
  });
}

async function executeTransactionUnlink({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const { transaction, link } = await resolveLinkedMovement({
    facade,
    ctx,
    args,
  });
  await facade.unlinkTransaction(ctx.userId, transaction.id);
  return {
    transactionId: transaction.id,
    unlinked: true,
    kind: link.kind,
    label: link.label,
  };
}

async function previewTransactionUnlink({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}) {
  const { transaction, link } = await resolveLinkedMovement({
    facade,
    ctx,
    args,
  });
  return financePreview({
    summary: `Se desvincula ${movementLabel(transaction)} de ${link.label ?? 'su planificación'}; la cuota, el cobro o la meta vuelven a su estado anterior`,
    total: 1,
    examples: [movementExample(transaction)],
    warnings: [],
  });
}

/** El movimiento que se revierte de forma suelta, ya validado. */
async function resolveReversibleMovement({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<TransactionLike> {
  const input = TRANSACTION_INPUT.parse(args);
  const transaction = await requireOwnedTransaction({
    facade,
    userId: ctx.userId,
    transactionId: input.transactionId,
  });
  assertReversible(transaction);
  return transaction;
}

/** La pata de una transferencia, ya validada, por el id que la identifica. */
async function resolveTransferLeg({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<TransactionLike> {
  const input = TRANSACTION_INPUT.parse(args);
  const leg = await requireOwnedTransaction({
    facade,
    userId: ctx.userId,
    transactionId: input.transactionId,
  });
  assertTransferLeg(leg);
  return leg;
}

/** El duplicado y el movimiento que queda, los dos del usuario. */
async function resolveMerge({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<{ duplicate: TransactionLike; kept: TransactionLike }> {
  const input = MERGE_INPUT.parse(args);
  const [duplicate, kept] = await Promise.all([
    requireOwnedTransaction({
      facade,
      userId: ctx.userId,
      transactionId: input.transactionId,
    }),
    requireOwnedTransaction({
      facade,
      userId: ctx.userId,
      transactionId: input.intoId,
    }),
  ]);
  return { duplicate, kept };
}

/** El movimiento con su vínculo de planificación, ya validado. */
async function resolveLinkedMovement({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}) {
  const input = UNLINK_INPUT.parse(args);
  const transaction = await requireOwnedTransaction({
    facade,
    userId: ctx.userId,
    transactionId: input.transactionId,
  });
  return { transaction, link: requireLink(transaction) };
}

/** Solo un movimiento confirmado y suelto se revierte por su cuenta. */
function assertReversible(transaction: TransactionLike): void {
  if (transaction.transferGroupId) {
    throw new AiCapabilityError(
      'TRANSACTION_NOT_REVERSIBLE',
      'A transfer leg is reversed with its transfer',
      { transactionId: transaction.id },
    );
  }
  if (transaction.status !== CONFIRMED) {
    throw new AiCapabilityError(
      'TRANSACTION_NOT_REVERSIBLE',
      'Only a confirmed movement can be reversed',
      { transactionId: transaction.id },
    );
  }
}

/** La pata de una transferencia es el punto de entrada de su reversión. */
function assertTransferLeg(transaction: TransactionLike): void {
  if (!transaction.transferGroupId) {
    throw new AiCapabilityError(
      'TRANSFER_NOT_REVERSIBLE',
      'The movement does not belong to a transfer',
      { transactionId: transaction.id },
    );
  }
}

function requireLink(transaction: TransactionLike) {
  const link = transaction.planningLink;
  if (!link) {
    throw new AiCapabilityError(
      'TRANSACTION_NOT_LINKED',
      'The movement has no planning link',
      { transactionId: transaction.id },
    );
  }
  return link;
}

function movementLabel(transaction: TransactionLike): string {
  return (
    transaction.merchant?.trim() ||
    transaction.description?.trim() ||
    'el movimiento'
  );
}

function movementExample(transaction: TransactionLike) {
  return {
    label: movementLabel(transaction),
    detail: `${previewMoney(transaction.amount, transaction.currency)} · ${previewDay(transaction.transactionDate)}`,
  };
}
