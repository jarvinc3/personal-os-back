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
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
import {
  requireOwnedAccount,
  requireOwnedSavingsGoal,
} from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const NOTES_MAX_CHARS = 500;
const ALLOCATION_KINDS = ['CONTRIBUTION', 'WITHDRAWAL'] as const;
const DEFAULT_ALLOCATION_KIND = 'CONTRIBUTION';

const ALLOCATE_INPUT = z
  .object({
    savingsGoalId: z
      .string()
      .uuid()
      .describe('Id de la meta, de finance_savings_goal_list.'),
    kind: z
      .enum(ALLOCATION_KINDS)
      .describe(
        'CONTRIBUTION aparta dinero; WITHDRAWAL lo devuelve a una cuenta.',
      )
      .optional(),
    amount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Importe con dos decimales y mayor que cero.'),
    date: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Día del movimiento (AAAA-MM-DD); si se omite, hoy.')
      .optional(),
    notes: z.string().trim().max(NOTES_MAX_CHARS).optional(),
    fromAccountId: z
      .string()
      .uuid()
      .describe('Cuenta de origen si el aporte sale de otra cuenta.')
      .optional(),
    toAccountId: z
      .string()
      .uuid()
      .describe('Cuenta que recibe el dinero en un retiro.')
      .optional(),
  })
  .strict()
  .refine(
    (value) => toMoney(value.amount).greaterThan(0),
    'El importe debe ser mayor que cero',
  )
  .refine(
    (value) => value.kind !== 'WITHDRAWAL' || Boolean(value.toAccountId),
    'Un retiro necesita toAccountId',
  );

const ALLOCATION_RESULT_PROPERTIES: Record<string, JsonObject> = {
  allocationId: { type: 'string' },
  savingsGoalId: { type: 'string' },
  kind: { type: 'string' },
  amount: { type: 'string' },
  contributedAt: { type: 'string' },
  transactionId: { type: ['string', 'null'] },
  transferGroupId: { type: ['string', 'null'] },
  goalCurrentAmount: { type: 'string' },
};

export function savingsGoalAllocateDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_savings_goal_allocate',
    moduleSlug: 'finance',
    title: 'Apartar o retirar dinero de una meta',
    version: 1,
    description:
      'Aparta dinero para una meta de ahorro EARMARK o lo devuelve a una cuenta. No mueve dinero real cuando la cuenta de origen es la misma de la meta: solo marca saldo como apartado. Una meta DEDICATED no acepta asignaciones manuales: su progreso sigue el saldo de la cuenta. Se deshace eliminando la asignación, que recalcula el saldo de la meta.',
    input: financeActionInput(ALLOCATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...ALLOCATION_RESULT_PROPERTIES },
      required: Object.keys(ALLOCATION_RESULT_PROPERTIES),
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
      if (!output || typeof output.allocationId !== 'string') {
        throw new Error('Finance savings goal allocation output is invalid');
      }
      return output;
    },
  });
}

export async function executeSavingsGoalAllocate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = ALLOCATE_INPUT.parse(args);
  const goal = await requireOwnedSavingsGoal({
    facade,
    userId,
    savingsGoalId: input.savingsGoalId,
  });
  const kind = input.kind ?? DEFAULT_ALLOCATION_KIND;
  if (
    kind === 'WITHDRAWAL' &&
    toMoney(input.amount).greaterThan(toMoney(goal.currentAmount))
  ) {
    throw new AiCapabilityError(
      'SAVINGS_GOAL_WITHDRAWAL_EXCEEDS_AVAILABLE',
      `The goal has ${goal.currentAmount} available`,
      { savingsGoalId: goal.id, available: goal.currentAmount },
    );
  }
  if (input.fromAccountId) {
    await requireOwnedAccount({
      facade,
      userId,
      accountId: input.fromAccountId,
    });
  }
  if (input.toAccountId) {
    await requireOwnedAccount({
      facade,
      userId,
      accountId: input.toAccountId,
    });
  }
  const allocation = await facade.recordSavingsGoalContribution(
    userId,
    goal.id,
    {
      kind,
      amount: toMoney(input.amount).toNumber(),
      ...(input.date ? { date: input.date } : {}),
      ...(input.notes ? { notes: input.notes } : {}),
      ...(input.fromAccountId ? { fromAccountId: input.fromAccountId } : {}),
      ...(input.toAccountId ? { toAccountId: input.toAccountId } : {}),
    },
  );
  const updated = await facade.getSavingsGoal(userId, goal.id);
  return {
    allocationId: allocation.id,
    savingsGoalId: goal.id,
    kind: allocation.kind,
    amount: moneyText(allocation.amount),
    contributedAt: allocation.contributedAt.toISOString(),
    transactionId: allocation.transactionId,
    transferGroupId: allocation.transferGroupId,
    goalCurrentAmount: moneyText(updated.currentAmount),
  };
}

function appliedAllocationId({
  payload,
  appliedResult,
}: AiActionUndoInput): string {
  const allocationId = appliedResult?.allocationId;
  if (typeof allocationId === 'string' && allocationId) {
    return allocationId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no allocationId',
    { savingsGoalId: payload.savingsGoalId },
  );
}

function goalIdOf({ payload }: AiActionUndoInput): string {
  const savingsGoalId = payload.savingsGoalId;
  if (typeof savingsGoalId === 'string' && savingsGoalId) {
    return savingsGoalId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no savingsGoalId',
    {},
  );
}

/** La asignación que dejó la acción, o null si ya no existe. */
async function findAppliedAllocation({
  facade,
  userId,
  input,
}: {
  facade: FinanceFacade;
  userId: string;
  input: AiActionUndoInput;
}) {
  return facade
    .getSavingsGoalContribution(
      userId,
      goalIdOf(input),
      appliedAllocationId(input),
    )
    .catch((error: unknown) => {
      if (error instanceof NotFoundException) {
        return null;
      }
      throw error;
    });
}

/** Deshacer solo procede mientras la asignación siga como la dejó la acción. */
export function savingsGoalAllocateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const allocation = await findAppliedAllocation({
      facade,
      userId: ctx.userId,
      input,
    });
    if (!allocation) {
      return 'UNDO_TARGET_MISSING';
    }
    const appliedAmount = input.appliedResult?.amount ?? input.payload.amount;
    const appliedKind =
      input.appliedResult?.kind ??
      input.payload.kind ??
      DEFAULT_ALLOCATION_KIND;
    const sameAmount =
      typeof appliedAmount === 'string' &&
      toMoney(allocation.amount).equals(toMoney(appliedAmount));
    return sameAmount && allocation.kind === appliedKind
      ? null
      : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa: elimina la asignación y recalcula el saldo de la meta. */
export function savingsGoalAllocateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const savingsGoalId = goalIdOf(input);
    const allocationId = appliedAllocationId(input);
    await facade.removeSavingsGoalContribution(
      ctx.userId,
      savingsGoalId,
      allocationId,
    );
    return { savingsGoalId, allocationId, removed: true };
  };
}
