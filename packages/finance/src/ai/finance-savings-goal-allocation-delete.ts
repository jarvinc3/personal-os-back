import { NotFoundException } from '@nestjs/common';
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
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewList,
  previewMoney,
} from './finance-ai-preview';
import { findTransaction, requireOwnedSavingsGoal } from './finance-ai-targets';
import {
  budgetProgressLines,
  movementExample,
  singleBalanceLines,
} from './finance-movement-preview';

const DELETE_INPUT = z
  .object({
    savingsGoalId: z
      .string()
      .uuid()
      .describe('Meta de ahorro, de finance_savings_goal_list.'),
    allocationId: z
      .string()
      .uuid()
      .describe(
        'Asignación o aporte de la meta que se elimina, tal como lo devuelve la lectura de asignaciones.',
      ),
  })
  .strict();

const DELETE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  savingsGoalId: { type: 'string' },
  allocationId: { type: 'string' },
  removed: { type: 'boolean' },
};

type GoalView = Awaited<ReturnType<FinanceFacade['getSavingsGoal']>>;
type AllocationView = Awaited<
  ReturnType<FinanceFacade['getSavingsGoalContribution']>
>;
type TransactionView = Awaited<ReturnType<FinanceFacade['getTransaction']>>;

type ResolvedAllocation = {
  goal: GoalView;
  allocation: AllocationView;
};

/** Elimina una asignación de una meta; la fila del aporte no se recupera. */
export function savingsGoalAllocationDeleteDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_savings_goal_allocation_delete',
    moduleSlug: 'finance',
    title: 'Quitar una asignación de una meta',
    version: 1,
    description:
      'Elimina una asignación o aporte de una meta de ahorro propia y recalcula el saldo de la meta. Si la asignación creó un movimiento o transferencia, también lo borra. Cubre las asignaciones y el alias deprecado de aportes. No se puede deshacer, así que siempre pide confirmación.',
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
    handler: (ctx, args) => executeAllocationDelete({ facade, ctx, args }),
    preview: (ctx, args) => previewAllocationDelete({ facade, ctx, args }),
  });
}

async function resolveAllocation({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<ResolvedAllocation> {
  const input = DELETE_INPUT.parse(args);
  const goal = await requireOwnedSavingsGoal({
    facade,
    userId: ctx.userId,
    savingsGoalId: input.savingsGoalId,
  });
  try {
    const allocation = await facade.getSavingsGoalContribution(
      ctx.userId,
      goal.id,
      input.allocationId,
    );
    return { goal, allocation };
  } catch (error) {
    if (error instanceof NotFoundException) {
      throw new AiCapabilityError(
        'SAVINGS_GOAL_ALLOCATION_NOT_FOUND',
        'The savings goal allocation was not found',
        { savingsGoalId: goal.id, allocationId: input.allocationId },
      );
    }
    throw error;
  }
}

function allocationDelta({
  goal,
  allocation,
}: {
  goal: GoalView;
  allocation: AllocationView;
}): ReturnType<typeof toMoney> {
  const amount = toMoney(allocation.amount);
  if (allocation.kind === 'CONTRIBUTION') {
    return amount.negated();
  }
  if (!goal.spendReducesProgress && allocation.transactionId) {
    return toMoney(0);
  }
  return amount;
}

async function affectedMovement({
  facade,
  ctx,
  allocation,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  allocation: AllocationView;
}): Promise<TransactionView | null> {
  if (allocation.transactionId) {
    return findTransaction({
      facade,
      userId: ctx.userId,
      transactionId: allocation.transactionId,
    });
  }
  if (!allocation.transferGroupId) {
    return null;
  }
  try {
    const page = await facade.listTransactions(ctx.userId, {
      transferGroupId: allocation.transferGroupId,
      limit: 50,
    });
    return page.items[0] ?? null;
  } catch {
    return null;
  }
}

async function previewAllocationDelete({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const { goal, allocation } = await resolveAllocation({
    facade,
    ctx,
    args,
  });
  const before = toMoney(goal.currentAmount);
  const afterRaw = before.plus(allocationDelta({ goal, allocation }));
  const after = afterRaw.isNegative() ? toMoney(0) : afterRaw;
  const movement = await affectedMovement({ facade, ctx, allocation });
  const direction = movement && movement.status === 'CONFIRMED' ? -1 : 0;
  const balance = movement
    ? await singleBalanceLines({
        facade,
        userId: ctx.userId,
        transaction: movement,
        direction,
      })
    : { examples: [], parts: [] };
  const progress = movement
    ? await budgetProgressLines({
        facade,
        userId: ctx.userId,
        transaction: movement,
        direction,
      })
    : { examples: [], parts: [] };
  const movementPart = movement ? ' y se borra su movimiento asociado' : '';
  const changes = [...balance.parts, ...progress.parts];
  const clause = changes.length ? `: ${previewList(changes)}` : '';
  return financePreview({
    summary: `Se elimina la asignación de ${previewMoney(toMoney(allocation.amount).toFixed(2), goal.currency)} de ${goal.name}${movementPart}: la meta pasa de ${previewMoney(before.toFixed(2), goal.currency)} a ${previewMoney(after.toFixed(2), goal.currency)}${clause}`,
    total: movement ? 2 : 1,
    examples: [
      {
        label: goal.name,
        detail: `Apartado ${previewMoney(before.toFixed(2), goal.currency)} → ${previewMoney(after.toFixed(2), goal.currency)}`,
      },
      ...(movement ? [movementExample(movement)] : []),
      ...balance.examples,
      ...progress.examples,
    ],
    warnings: [IRREVERSIBLE_WARNING],
  });
}

async function executeAllocationDelete({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const { goal, allocation } = await resolveAllocation({
    facade,
    ctx,
    args,
  });
  await facade.removeSavingsGoalContribution(
    ctx.userId,
    goal.id,
    allocation.id,
  );
  return {
    savingsGoalId: goal.id,
    allocationId: allocation.id,
    removed: true,
  };
}
