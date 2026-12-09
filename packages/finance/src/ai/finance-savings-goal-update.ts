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
import type { UpdateSavingsGoalDto } from '../planning/presentation/dto/update-savings-goal.dto';
import { isoDay } from '../shared/domain/local-day';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
import { requireOwnedSavingsGoal } from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';
import {
  SAVINGS_GOAL_VIEW_PROPERTIES,
  accountNameMap,
  savingsGoalView,
} from './finance-planning-views';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const NAME_MAX_CHARS = 120;
const DESCRIPTION_MAX_CHARS = 500;

const EDITABLE_FIELDS = [
  'name',
  'description',
  'targetAmount',
  'targetDate',
  'accountId',
  'mode',
  'currency',
  'spendReducesProgress',
] as const;

type EditableField = (typeof EDITABLE_FIELDS)[number];

const UPDATE_INPUT = z
  .object({
    savingsGoalId: z
      .string()
      .uuid()
      .describe('Id de la meta, de finance_savings_goal_list.'),
    name: z.string().trim().min(1).max(NAME_MAX_CHARS).optional(),
    description: z
      .string()
      .trim()
      .min(1)
      .max(DESCRIPTION_MAX_CHARS)
      .nullable()
      .describe('Descripción nueva; null la quita.')
      .optional(),
    targetAmount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Objetivo nuevo, con dos decimales y mayor que cero.')
      .optional(),
    targetDate: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .nullable()
      .describe('Fecha objetivo nueva (AAAA-MM-DD); null la quita.')
      .optional(),
    accountId: z
      .string()
      .uuid()
      .describe('Cuenta nueva de la meta, de finance_account_list.')
      .optional(),
    mode: z.enum(['EARMARK', 'DEDICATED']).optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    spendReducesProgress: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) => EDITABLE_FIELDS.some((field) => value[field] !== undefined),
    'Indica al menos un campo para cambiar',
  )
  .refine(
    (value) =>
      value.targetAmount === undefined ||
      toMoney(value.targetAmount).greaterThan(0),
    'El objetivo debe ser mayor que cero',
  );

const PREVIOUS_PROPERTIES: Record<string, JsonObject> = {
  name: { type: 'string' },
  description: { type: ['string', 'null'] },
  targetAmount: { type: 'string' },
  targetDate: { type: ['string', 'null'] },
  accountId: { type: ['string', 'null'] },
  mode: { type: 'string' },
  currency: { type: 'string' },
  spendReducesProgress: { type: 'boolean' },
};

export function savingsGoalUpdateDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_savings_goal_update',
    moduleSlug: 'finance',
    title: 'Editar una meta de ahorro',
    version: 1,
    description:
      'Cambia el nombre, la descripción, el objetivo, la fecha, la cuenta, el modo o la moneda de una meta propia. El saldo apartado no se toca: solo cambia con aportes y retiros. Se deshace devolviendo los valores anteriores, si nadie los cambió después.',
    input: financeActionInput(UPDATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        ...SAVINGS_GOAL_VIEW_PROPERTIES,
        changed: { type: 'array', items: { type: 'string' } },
        previous: {
          type: 'object',
          properties: { ...PREVIOUS_PROPERTIES },
          required: Object.keys(PREVIOUS_PROPERTIES),
          additionalProperties: false,
        },
      },
      required: [
        ...Object.keys(SAVINGS_GOAL_VIEW_PROPERTIES),
        'changed',
        'previous',
      ],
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
        typeof output.savingsGoalId !== 'string' ||
        !Array.isArray(output.changed) ||
        !asObject(output.previous)
      ) {
        throw new Error('Finance savings goal update output is invalid');
      }
      return output;
    },
  });
}

export async function executeSavingsGoalUpdate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPDATE_INPUT.parse(args);
  const current = await requireOwnedSavingsGoal({
    facade,
    userId,
    savingsGoalId: input.savingsGoalId,
  });
  const changed = EDITABLE_FIELDS.filter((field) => input[field] !== undefined);
  const updated = await facade.updateSavingsGoal(
    userId,
    input.savingsGoalId,
    updateCommand(input, changed),
  );
  const accounts = await facade.listAccounts(userId);
  return {
    ...savingsGoalView({
      goal: updated,
      accountName: updated.accountId
        ? (accountNameMap(accounts).get(updated.accountId) ?? null)
        : null,
    }),
    changed: [...changed],
    previous: previousValues(current),
  };
}

/** Solo los campos pedidos: un cambio no borra lo que la acción no nombró. */
function updateCommand(
  input: z.infer<typeof UPDATE_INPUT>,
  changed: readonly EditableField[],
): UpdateSavingsGoalDto {
  const command: UpdateSavingsGoalDto = {};
  for (const field of changed) {
    if (field === 'targetAmount') {
      command.targetAmount = toMoney(input.targetAmount ?? '0').toNumber();
      continue;
    }
    command[field] = input[field] as never;
  }
  return command;
}

/** La inversa arma el payload con los tipos que recibe el DTO del dominio. */
function restoreCommand(
  previous: Record<string, unknown>,
  changed: readonly EditableField[],
): UpdateSavingsGoalDto {
  const command: UpdateSavingsGoalDto = {};
  for (const field of changed) {
    const value = previous[field];
    if (field === 'targetAmount' && typeof value === 'string') {
      command.targetAmount = toMoney(value).toNumber();
      continue;
    }
    command[field] = value as never;
  }
  return command;
}

function previousValues(
  current: Awaited<ReturnType<FinanceFacade['getSavingsGoal']>>,
): Record<EditableField, string | boolean | null> {
  return {
    name: current.name,
    description: current.description,
    targetAmount: moneyText(current.targetAmount),
    targetDate: current.targetDate ? isoDay(current.targetDate) : null,
    accountId: current.accountId,
    mode: current.mode,
    currency: current.currency,
    spendReducesProgress: current.spendReducesProgress,
  };
}

function storedUpdate({ payload, appliedResult }: AiActionUndoInput): {
  savingsGoalId: string;
  changed: EditableField[];
  previous: Record<string, unknown> | null;
} {
  const savingsGoalId = payload.savingsGoalId;
  // Los valores que dejó la acción están en el resultado, no en la entrada.
  const applied = appliedResult ?? payload;
  const changed = applied.changed;
  if (typeof savingsGoalId !== 'string' || !Array.isArray(changed)) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no changed goal fields',
      {},
    );
  }
  return {
    savingsGoalId,
    changed: changed.filter((field): field is EditableField =>
      EDITABLE_FIELDS.includes(field as EditableField),
    ),
    previous: asObject(applied.previous),
  };
}

/**
 * Se deshace solo si la meta sigue con los valores que dejó la acción; un
 * cambio posterior se respeta y se informa.
 */
export function savingsGoalUpdateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedUpdate(input);
    const current = await facade
      .getSavingsGoal(ctx.userId, stored.savingsGoalId)
      .catch((error: unknown) => {
        if (error instanceof NotFoundException) {
          return null;
        }
        throw error;
      });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asObject(input.appliedResult) ?? {};
    const untouched = stored.changed.every((field) =>
      sameValue({ field, current, applied }),
    );
    return untouched ? null : 'UNDO_TARGET_CHANGED';
  };
}

/** La comparación usa el mismo formato que publica la acción aplicada. */
function sameValue({
  field,
  current,
  applied,
}: {
  field: EditableField;
  current: Awaited<ReturnType<FinanceFacade['getSavingsGoal']>>;
  applied: JsonObject;
}): boolean {
  if (field === 'targetAmount') {
    return (
      typeof applied.targetAmount === 'string' &&
      toMoney(current.targetAmount).equals(toMoney(applied.targetAmount))
    );
  }
  if (field === 'targetDate') {
    const currentDay = current.targetDate ? isoDay(current.targetDate) : null;
    return currentDay === applied.targetDate;
  }
  return current[field] === applied[field];
}

/** La inversa: devuelve cada campo tocado al valor que tenía antes. */
export function savingsGoalUpdateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedUpdate(input);
    if (!stored.previous) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        'The stored action has no previous goal values',
        {},
      );
    }
    const command = restoreCommand(stored.previous, stored.changed);
    await facade.updateSavingsGoal(ctx.userId, stored.savingsGoalId, command);
    return {
      savingsGoalId: stored.savingsGoalId,
      restored: [...stored.changed],
    };
  };
}
