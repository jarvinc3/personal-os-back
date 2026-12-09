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
import { NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { isoDay } from '../shared/domain/local-day';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
import { requireOwnedCategory } from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const NAME_MAX_CHARS = 120;

const CREATE_INPUT = z
  .object({
    categoryId: z
      .string()
      .uuid()
      .describe(
        'Categoría de gasto del presupuesto, de finance_category_list.',
      ),
    amountLimit: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Tope del periodo, con dos decimales, mayor que cero.'),
    month: z
      .string()
      .regex(MONTH_PATTERN)
      .describe(
        'Mes del presupuesto en formato AAAA-MM. Si falta, usa periodStart y periodEnd.',
      )
      .optional(),
    periodStart: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Primer día del periodo (AAAA-MM-DD).')
      .optional(),
    periodEnd: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Último día del periodo (AAAA-MM-DD).')
      .optional(),
    alertThresholdPct: z
      .number()
      .int()
      .min(0)
      .max(100)
      .describe('Porcentaje del tope a partir del cual avisar.')
      .optional(),
    name: z.string().trim().min(1).max(NAME_MAX_CHARS).optional(),
  })
  .strict()
  .refine(
    (value) =>
      Boolean(value.month) ||
      (Boolean(value.periodStart) && Boolean(value.periodEnd)),
    'Indica el mes o el periodo completo',
  )
  .refine(
    (value) => toMoney(value.amountLimit).greaterThan(0),
    'El tope debe ser mayor que cero',
  );

const CREATE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  budgetId: { type: 'string' },
  categoryId: { type: 'string' },
  categoryName: { type: 'string' },
  baseCurrency: { type: 'string' },
  amountLimit: { type: 'string' },
  periodStart: { type: 'string' },
  periodEnd: { type: 'string' },
};

export function budgetCreateDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_budget_create',
    moduleSlug: 'finance',
    title: 'Crear un presupuesto del mes',
    version: 1,
    description:
      'Crea un presupuesto de gasto para una categoría y un periodo. Con finance_budget_overview se lee lo que ya existe. Se deshace mandándolo a la papelera.',
    input: financeActionInput(CREATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...CREATE_RESULT_PROPERTIES },
      required: Object.keys(CREATE_RESULT_PROPERTIES),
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
        typeof output.budgetId !== 'string' ||
        typeof output.amountLimit !== 'string'
      ) {
        throw new Error('Finance budget output is invalid');
      }
      return output;
    },
  });
}

export async function executeBudgetCreate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = CREATE_INPUT.parse(args);
  const category = await requireOwnedCategory({
    facade,
    userId,
    categoryId: input.categoryId,
  });
  if (category.type !== 'EXPENSE') {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      `Category ${category.id} is ${category.type}, not EXPENSE`,
      { categoryId: category.id },
    );
  }
  const period = budgetPeriod(input);
  const [baseCurrency, created] = await Promise.all([
    facade.getBaseCurrency(userId),
    facade.createBudget(userId, {
      categoryIds: [category.id],
      periodType: 'MONTHLY',
      periodStart: period.start,
      periodEnd: period.end,
      // El tope ya viene validado con dos decimales y no pasa por aritmética.
      amountLimit: toMoney(input.amountLimit).toNumber(),
      ...(input.alertThresholdPct === undefined
        ? {}
        : { alertThresholdPct: input.alertThresholdPct }),
      ...(input.name ? { name: input.name } : {}),
    }),
  ]);
  return {
    budgetId: created.id,
    categoryId: category.id,
    categoryName: category.name,
    baseCurrency,
    amountLimit: moneyText(created.amountLimit),
    periodStart: isoDay(created.periodStart),
    periodEnd: isoDay(created.periodEnd),
  };
}

/** El periodo pedido: el mes completo o el rango que dio el usuario. */
function budgetPeriod(input: {
  month?: string;
  periodStart?: string;
  periodEnd?: string;
}): { start: string; end: string } {
  if (!input.month) {
    return fullPeriod(input.periodStart, input.periodEnd);
  }
  const [year, monthNumber] = input.month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return {
    start: `${input.month}-01`,
    end: `${input.month}-${String(lastDay).padStart(2, '0')}`,
  };
}

/** Sin mes, el rango tiene que venir completo: el esquema ya lo exigió. */
function fullPeriod(
  periodStart: string | undefined,
  periodEnd: string | undefined,
): { start: string; end: string } {
  if (!periodStart || !periodEnd) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'A budget needs a month or a full period',
      {},
    );
  }
  return { start: periodStart, end: periodEnd };
}

function storedBudgetId({ payload }: AiActionUndoInput): string {
  const budgetId = payload.budgetId;
  if (typeof budgetId === 'string' && budgetId) {
    return budgetId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no budgetId',
    {},
  );
}

/** Deshacer solo procede mientras el presupuesto siga con el tope que dejó. */
export function budgetCreateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const budgetId = storedBudgetId(input);
    const budget = await facade
      .getBudget(ctx.userId, budgetId)
      .catch((error: unknown) => {
        if (error instanceof NotFoundException) {
          return null;
        }
        throw error;
      });
    if (!budget) {
      return 'UNDO_TARGET_MISSING';
    }
    const appliedLimit = input.appliedResult?.amountLimit;
    return typeof appliedLimit === 'string' &&
      toMoney(budget.amountLimit).equals(toMoney(appliedLimit))
      ? null
      : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa: el presupuesto cae en la papelera y se puede restaurar. */
export function budgetCreateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const budgetId = storedBudgetId(input);
    await facade.deleteBudget(ctx.userId, budgetId);
    return { budgetId, deleted: true };
  };
}
