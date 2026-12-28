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
import { findSavingsGoal, requireOwnedAccount } from './finance-ai-targets';
import {
  SAVINGS_GOAL_VIEW_PROPERTIES,
  savingsGoalView,
  validateSavingsGoalView,
  viewSchema,
} from './finance-planning-views';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const NAME_MAX_CHARS = 120;
const DESCRIPTION_MAX_CHARS = 500;

const CREATE_INPUT = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(NAME_MAX_CHARS)
      .describe('Nombre de la meta, en español.'),
    targetAmount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Cuánto quiere ahorrar, con dos decimales y mayor que cero.'),
    accountId: z
      .string()
      .uuid()
      .describe('Cuenta de la meta, de finance_account_list.'),
    description: z
      .string()
      .trim()
      .min(1)
      .max(DESCRIPTION_MAX_CHARS)
      .describe('Para qué es la meta, en una frase.')
      .optional(),
    mode: z
      .enum(['EARMARK', 'DEDICATED'])
      .describe(
        'EARMARK aparta saldo de la cuenta compartida; DEDICATED usa el saldo de una cuenta INVESTMENT o SAVINGS sin metas como meta dedicada 1:1.',
      )
      .optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .describe('Moneda de la meta; si se omite, la de la cuenta.')
      .optional(),
    targetDate: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Fecha objetivo (AAAA-MM-DD).')
      .optional(),
    currentAmount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe(
        'Lo que ya tiene apartado para esta meta, solo en EARMARK. En DEDICATED se ignora: el progreso es el saldo de la cuenta.',
      )
      .optional(),
    spendReducesProgress: z
      .boolean()
      .describe(
        'Si gastar de la cuenta resta progreso a la meta. Por defecto sí.',
      )
      .optional(),
  })
  .strict()
  .refine(
    (value) => toMoney(value.targetAmount).greaterThan(0),
    'El objetivo debe ser mayor que cero',
  );

export function savingsGoalCreateDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_savings_goal_create',
    moduleSlug: 'finance',
    title: 'Crear una meta de ahorro',
    version: 1,
    description:
      'Crea una meta de ahorro en una cuenta del usuario. Elige accountId con finance_account_list: no lo inventes. Se deshace mandando la meta a la papelera, siempre que nadie le haya apartado dinero después.',
    input: financeActionInput(CREATE_INPUT),
    outputSchema: viewSchema(SAVINGS_GOAL_VIEW_PROPERTIES),
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    undo,
    undoCheck,
    validateOutput: validateSavingsGoalView,
  });
}

export async function executeSavingsGoalCreate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = CREATE_INPUT.parse(args);
  const account = await requireOwnedAccount({
    facade,
    userId,
    accountId: input.accountId,
  });
  const created = await facade.createSavingsGoal(userId, {
    name: input.name,
    targetAmount: toMoney(input.targetAmount).toNumber(),
    accountId: account.id,
    ...(input.description ? { description: input.description } : {}),
    ...(input.mode ? { mode: input.mode } : {}),
    currency: input.currency ?? account.currency,
    ...(input.targetDate ? { targetDate: input.targetDate } : {}),
    ...(input.currentAmount
      ? { currentAmount: toMoney(input.currentAmount).toNumber() }
      : {}),
    ...(input.spendReducesProgress !== undefined
      ? { spendReducesProgress: input.spendReducesProgress }
      : {}),
  });
  return savingsGoalView({ goal: created, accountName: account.name });
}

function appliedGoalId({ payload, appliedResult }: AiActionUndoInput): string {
  const savingsGoalId = appliedResult?.savingsGoalId ?? payload.savingsGoalId;
  if (typeof savingsGoalId === 'string' && savingsGoalId) {
    return savingsGoalId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no savingsGoalId',
    {},
  );
}

/** El saldo que dejó la creación: si alguien aportó después, no se borra. */
function createdAmount({ payload, appliedResult }: AiActionUndoInput): string {
  const currentAmount = appliedResult?.currentAmount ?? payload.currentAmount;
  return typeof currentAmount === 'string' ? currentAmount : '0.00';
}

export function savingsGoalCreateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const goalId = appliedGoalId(input);
    const goal = await findSavingsGoal({
      facade,
      userId: ctx.userId,
      savingsGoalId: goalId,
    });
    if (!goal) {
      return 'UNDO_TARGET_MISSING';
    }
    return toMoney(goal.currentAmount).equals(toMoney(createdAmount(input)))
      ? null
      : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa: la meta cae en la papelera y se puede restaurar. */
export function savingsGoalCreateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const savingsGoalId = appliedGoalId(input);
    await facade.deleteSavingsGoal(ctx.userId, savingsGoalId);
    return { savingsGoalId, deleted: true };
  };
}
