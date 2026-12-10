import type { ManualTransactionType } from '../shared/domain/transaction-status';
import { NotFoundException } from '@nestjs/common';
import {
  AiCapabilityError,
  defineAiAction,
  type AiActionHandler,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import type { LinkTransactionCommand } from '../planning/application/link-transaction.use-case';
import {
  TRANSACTION_LINK_KIND,
  TRANSACTION_LINKED,
  TRANSACTION_LINK_INVALID,
  TRANSACTION_LINK_TARGET_NOT_FOUND,
  type TransactionLinkKind,
} from '../shared/domain/transaction-links';
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
import {
  requireOwnedLoan,
  requireOwnedReceivable,
  requireOwnedSavingsGoal,
  requireOwnedTransaction,
} from './finance-ai-targets';
import { asObject } from './finance-ai-views';

const LINK_KINDS = [
  TRANSACTION_LINK_KIND.LOAN_INSTALLMENT,
  TRANSACTION_LINK_KIND.RECEIVABLE_PAYMENT,
  TRANSACTION_LINK_KIND.SAVINGS_CONTRIBUTION,
] as const;

const CONFIRMED = 'CONFIRMED';

const LINK_INPUT = z
  .object({
    transactionId: z
      .string()
      .uuid()
      .describe('Movimiento confirmado, de finance_transaction_list.'),
    kind: z
      .enum(LINK_KINDS)
      .describe(
        'LOAN_INSTALLMENT para una cuota, RECEIVABLE_PAYMENT para un cobro, SAVINGS_CONTRIBUTION para una meta.',
      ),
    loanId: z
      .string()
      .uuid()
      .describe('Préstamo de la cuota, de finance_loan_list.')
      .optional(),
    installmentId: z
      .string()
      .uuid()
      .describe('Cuota del préstamo, de finance_loan_schedule.')
      .optional(),
    receivableId: z
      .string()
      .uuid()
      .describe('Cobro, de finance_receivable_list.')
      .optional(),
    goalId: z
      .string()
      .uuid()
      .describe('Meta de ahorro, de finance_savings_goal_list.')
      .optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.kind !== TRANSACTION_LINK_KIND.LOAN_INSTALLMENT ||
      (Boolean(value.loanId) &&
        Boolean(value.installmentId) &&
        !value.receivableId &&
        !value.goalId),
    'Una cuota necesita loanId y installmentId, y ningún otro destino',
  )
  .refine(
    (value) =>
      value.kind !== TRANSACTION_LINK_KIND.RECEIVABLE_PAYMENT ||
      (Boolean(value.receivableId) &&
        !value.loanId &&
        !value.installmentId &&
        !value.goalId),
    'Un cobro necesita receivableId, y ningún otro destino',
  )
  .refine(
    (value) =>
      value.kind !== TRANSACTION_LINK_KIND.SAVINGS_CONTRIBUTION ||
      (Boolean(value.goalId) &&
        !value.loanId &&
        !value.installmentId &&
        !value.receivableId),
    'Una meta necesita goalId, y ningún otro destino',
  );

const LINK_RESULT_PROPERTIES: Record<string, JsonObject> = {
  transactionId: { type: 'string' },
  kind: { type: 'string' },
  targetId: { type: 'string' },
  linkRowId: { type: ['string', 'null'] },
  label: { type: 'string' },
};

export function transactionLinkDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_transaction_link',
    moduleSlug: 'finance',
    title: 'Unir un movimiento con su cuota, cobro o meta',
    version: 1,
    description:
      'Aplica el efecto de planificación de un movimiento ya confirmado: pagar su cuota, su cobro o apartarlo en una meta. No crea otro movimiento. Se deshace con el mismo vínculo, que devuelve la cuota, el cobro o la meta a su estado anterior.',
    input: financeActionInput(LINK_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...LINK_RESULT_PROPERTIES },
      required: Object.keys(LINK_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    undo,
    undoCheck,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.transactionId !== 'string' ||
        typeof output.targetId !== 'string'
      ) {
        throw new Error('Finance transaction link output is invalid');
      }
      return output;
    },
  });
}

export async function executeTransactionLink({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = LINK_INPUT.parse(args);
  const transaction = await requireOwnedTransaction({
    facade,
    userId,
    transactionId: input.transactionId,
  });
  assertLinkable(transaction);
  const command = await resolveLinkCommand({
    facade,
    userId,
    input,
    transaction,
  });
  const descriptor = await facade.linkTransaction(
    userId,
    input.transactionId,
    command,
  );
  const linked = await facade.getTransaction(userId, input.transactionId);
  return {
    transactionId: input.transactionId,
    kind: descriptor.kind,
    targetId: descriptor.targetId,
    // El id de la fila del vínculo (cuota, pago o asignación), que es lo que
    // publica el movimiento; no siempre coincide con el destino del comando.
    linkRowId: linked.planningLink?.targetId ?? null,
    label: descriptor.label,
  };
}

type LinkableTransaction = Awaited<ReturnType<FinanceFacade['getTransaction']>>;

/** Solo un movimiento confirmado y suelto puede recibir un vínculo. */
function assertLinkable(transaction: LinkableTransaction): void {
  if (transaction.status !== CONFIRMED) {
    throw new AiCapabilityError(
      TRANSACTION_LINK_INVALID,
      'Only a confirmed movement can be linked',
      { transactionId: transaction.id },
    );
  }
  if (transaction.transferGroupId || transaction.planningLink) {
    throw new AiCapabilityError(
      TRANSACTION_LINKED,
      'The movement already has a link',
      { transactionId: transaction.id },
    );
  }
}

async function resolveLinkCommand({
  facade,
  userId,
  input,
  transaction,
}: {
  facade: FinanceFacade;
  userId: string;
  input: z.infer<typeof LINK_INPUT>;
  transaction: LinkableTransaction;
}): Promise<LinkTransactionCommand> {
  if (input.kind === TRANSACTION_LINK_KIND.LOAN_INSTALLMENT) {
    return resolveInstallmentLink({
      facade,
      userId,
      transaction,
      loanId: input.loanId,
      installmentId: input.installmentId,
    });
  }
  if (input.kind === TRANSACTION_LINK_KIND.RECEIVABLE_PAYMENT) {
    return resolveReceivableLink({
      facade,
      userId,
      transaction,
      receivableId: input.receivableId,
    });
  }
  return resolveGoalLink({
    facade,
    userId,
    transaction,
    goalId: input.goalId,
  });
}

async function resolveInstallmentLink({
  facade,
  userId,
  transaction,
  loanId,
  installmentId,
}: {
  facade: FinanceFacade;
  userId: string;
  transaction: LinkableTransaction;
  loanId: string | undefined;
  installmentId: string | undefined;
}): Promise<LinkTransactionCommand> {
  assertMovementSide(transaction, 'DEBIT');
  if (!loanId || !installmentId) {
    throw new AiCapabilityError(
      TRANSACTION_LINK_TARGET_NOT_FOUND,
      'The link needs a loan and an installment',
      {},
    );
  }
  await requireOwnedLoan({ facade, userId, loanId });
  const schedule = await facade.getLoanSchedule(userId, loanId);
  const installment = schedule.find(
    (candidate) => candidate.id === installmentId,
  );
  if (!installment) {
    throw new AiCapabilityError(
      TRANSACTION_LINK_TARGET_NOT_FOUND,
      'The installment does not belong to the loan',
      { loanId, installmentId },
    );
  }
  if (installment.transactionId || installment.paidAt) {
    throw new AiCapabilityError(
      TRANSACTION_LINKED,
      'The installment already has a payment',
      { loanId, installmentId },
    );
  }
  return {
    kind: TRANSACTION_LINK_KIND.LOAN_INSTALLMENT,
    loanId,
    installmentId,
  };
}

async function resolveReceivableLink({
  facade,
  userId,
  transaction,
  receivableId,
}: {
  facade: FinanceFacade;
  userId: string;
  transaction: LinkableTransaction;
  receivableId: string | undefined;
}): Promise<LinkTransactionCommand> {
  assertMovementSide(transaction, 'CREDIT');
  if (!receivableId) {
    throw new AiCapabilityError(
      TRANSACTION_LINK_TARGET_NOT_FOUND,
      'The link needs a receivable',
      {},
    );
  }
  await requireOwnedReceivable({ facade, userId, receivableId });
  return {
    kind: TRANSACTION_LINK_KIND.RECEIVABLE_PAYMENT,
    receivableId,
  };
}

async function resolveGoalLink({
  facade,
  userId,
  transaction,
  goalId,
}: {
  facade: FinanceFacade;
  userId: string;
  transaction: LinkableTransaction;
  goalId: string | undefined;
}): Promise<LinkTransactionCommand> {
  if (!goalId) {
    throw new AiCapabilityError(
      TRANSACTION_LINK_TARGET_NOT_FOUND,
      'The link needs a savings goal',
      {},
    );
  }
  const goal = await requireOwnedSavingsGoal({
    facade,
    userId,
    savingsGoalId: goalId,
  });
  if (
    !transaction.accountId ||
    (goal.accountId && goal.accountId !== transaction.accountId)
  ) {
    throw new AiCapabilityError(
      TRANSACTION_LINK_INVALID,
      'The movement does not belong to the goal account',
      { goalId, transactionId: transaction.id },
    );
  }
  return { kind: TRANSACTION_LINK_KIND.SAVINGS_CONTRIBUTION, goalId };
}

/** El dominio exige el lado del movimiento: gasto para una cuota, ingreso para un cobro. */
function assertMovementSide(
  transaction: LinkableTransaction,
  type: ManualTransactionType,
): void {
  if (transaction.type === type && transaction.accountId) {
    return;
  }
  throw new AiCapabilityError(
    TRANSACTION_LINK_INVALID,
    `The movement must be ${type} and have an account`,
    { transactionId: transaction.id },
  );
}

type StoredLink = {
  transactionId: string;
  kind: TransactionLinkKind;
  targetId: string;
  linkRowId: string | null;
};

function storedLink({ payload, appliedResult }: AiActionUndoInput): StoredLink {
  const transactionId = payload.transactionId;
  const kind = appliedResult?.kind ?? payload.kind;
  const targetId = appliedResult?.targetId ?? linkTargetId({ kind, payload });
  if (
    typeof transactionId !== 'string' ||
    typeof kind !== 'string' ||
    typeof targetId !== 'string'
  ) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no link',
      {},
    );
  }
  return {
    transactionId,
    kind: kind as TransactionLinkKind,
    targetId,
    linkRowId:
      typeof appliedResult?.linkRowId === 'string'
        ? appliedResult.linkRowId
        : null,
  };
}

/** El destino del comando, para acciones guardadas sin resultado. */
function linkTargetId({
  kind,
  payload,
}: {
  kind: unknown;
  payload: AiActionUndoInput['payload'];
}): unknown {
  if (kind === TRANSACTION_LINK_KIND.LOAN_INSTALLMENT) {
    return payload.installmentId;
  }
  if (kind === TRANSACTION_LINK_KIND.RECEIVABLE_PAYMENT) {
    return payload.receivableId;
  }
  return payload.goalId;
}

/** Se deshace solo si el movimiento sigue con el mismo vínculo. */
export function transactionLinkUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedLink(input);
    const transaction = await facade
      .getTransaction(ctx.userId, stored.transactionId)
      .catch((error: unknown) => {
        if (error instanceof NotFoundException) {
          return null;
        }
        throw error;
      });
    if (!transaction) {
      return 'UNDO_TARGET_MISSING';
    }
    const link = transaction.planningLink;
    if (!link) {
      return 'UNDO_TARGET_MISSING';
    }
    if (link.kind !== stored.kind) {
      return 'UNDO_TARGET_CHANGED';
    }
    // El id de la fila del vínculo es el que deja el movimiento; el destino del
    // comando (cobro o meta) no coincide con él.
    const sameTarget = stored.linkRowId
      ? link.targetId === stored.linkRowId
      : stored.kind === TRANSACTION_LINK_KIND.LOAN_INSTALLMENT
        ? link.targetId === stored.targetId
        : true;
    return sameTarget ? null : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa: quita el vínculo y deshace el efecto de dominio. */
export function transactionLinkUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedLink(input);
    await facade.unlinkTransaction(ctx.userId, stored.transactionId);
    return {
      transactionId: stored.transactionId,
      unlinked: true,
      kind: stored.kind,
      targetId: stored.targetId,
    };
  };
}
