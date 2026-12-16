import { NotFoundException } from '@nestjs/common';
import {
  AiCapabilityError,
  defineAiAction,
  type AiActionHandler,
  type AiActionPreview,
  type AiActionPreviewHandler,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import type { UpdateBudgetDto } from '../planning/presentation/dto/update-budget.dto';
import { isoDay } from '../shared/domain/local-day';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
import { runFinanceMutation } from './finance-ai-errors';
import { financePreview } from './finance-ai-preview';
import { requireOwnedCategory } from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';

const NAME_MAX_CHARS = 120;
const MONEY_PATTERN = /^-?\d+(\.\d{1,2})?$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const BUDGET_PERIODS = ['MONTHLY', 'BIWEEKLY', 'CUSTOM'] as const;
const BUDGET_ROLLOVERS = ['NONE', 'SURPLUS', 'SURPLUS_AND_DEFICIT'] as const;
const MAX_CATEGORY_IDS = 20;

const BUDGET_FIELDS = [
  'name',
  'categoryIds',
  'periodType',
  'periodStart',
  'periodEnd',
  'amountLimit',
  'alertThresholdPct',
  'includeChildren',
  'rollover',
  'recurring',
] as const;
type BudgetField = (typeof BUDGET_FIELDS)[number];

type BudgetView = Awaited<ReturnType<FinanceFacade['getBudget']>>;

const UPDATE_INPUT = z
  .object({
    budgetId: z
      .string()
      .uuid()
      .describe('Presupuesto a editar, de finance_budget_overview.'),
    name: z
      .string()
      .max(NAME_MAX_CHARS)
      .describe('Nombre del presupuesto.')
      .optional(),
    categoryIds: z
      .array(z.string().min(1))
      .min(1)
      .max(MAX_CATEGORY_IDS)
      .describe('Categorías de gasto del presupuesto; reemplaza las actuales.')
      .optional(),
    categoryId: z
      .string()
      .describe('Campo antiguo de una sola categoría; usa categoryIds.')
      .optional(),
    periodType: z.enum(BUDGET_PERIODS).optional(),
    periodStart: z.string().regex(DATE_ONLY_PATTERN).optional(),
    periodEnd: z.string().regex(DATE_ONLY_PATTERN).optional(),
    amountLimit: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Tope del periodo, con dos decimales.')
      .optional(),
    alertThresholdPct: z
      .number()
      .min(0)
      .max(100)
      .describe('Porcentaje del tope a partir del cual avisar.')
      .optional(),
    includeChildren: z.boolean().optional(),
    rollover: z.enum(BUDGET_ROLLOVERS).optional(),
    recurring: z.boolean().optional(),
  })
  .strict();

const BUDGET_RESULT_PROPERTIES: Record<string, JsonObject> = {
  budgetId: { type: 'string' },
  name: { type: ['string', 'null'] },
  categoryIds: { type: 'array', items: { type: 'string' } },
  categoryName: { type: ['string', 'null'] },
  periodType: { type: 'string' },
  periodStart: { type: 'string' },
  periodEnd: { type: 'string' },
  amountLimit: { type: 'string' },
  amountSpent: { type: 'string' },
  alertThresholdPct: { type: 'number' },
  includeChildren: { type: 'boolean' },
  rollover: { type: 'string' },
  recurring: { type: 'boolean' },
  changed: { type: 'array', items: { type: 'string' } },
};

const PREVIOUS_PROPERTIES: Record<string, JsonObject> = {
  name: { type: ['string', 'null'] },
  categoryIds: { type: 'array', items: { type: 'string' } },
  periodType: { type: 'string' },
  periodStart: { type: 'string' },
  periodEnd: { type: 'string' },
  amountLimit: { type: 'string' },
  alertThresholdPct: { type: 'number' },
  includeChildren: { type: 'boolean' },
  rollover: { type: 'string' },
  recurring: { type: 'boolean' },
};

export function budgetUpdateDefinition({
  handler,
  preview,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  preview: AiActionPreviewHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_budget_update',
    moduleSlug: 'finance',
    title: 'Editar un presupuesto',
    version: 1,
    description:
      'Cambia cualquiera de los campos de un presupuesto propio: nombre, categorías, periodo, tope, umbral de aviso, inclusión de subcategorías, arrastre o repetición. Para cambiar solo el tope existe finance_budget_update_limit. Se deshace devolviendo los valores anteriores, si nadie los cambió después.',
    input: financeActionInput(UPDATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        ...BUDGET_RESULT_PROPERTIES,
        previous: {
          type: 'object',
          properties: { ...PREVIOUS_PROPERTIES },
          required: Object.keys(PREVIOUS_PROPERTIES),
          additionalProperties: false,
        },
      },
      required: [...Object.keys(BUDGET_RESULT_PROPERTIES), 'previous'],
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    preview,
    undo,
    undoCheck,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.budgetId !== 'string' ||
        typeof output.amountLimit !== 'string' ||
        !Array.isArray(output.changed) ||
        !asObject(output.previous)
      ) {
        throw new Error('Finance budget update output is invalid');
      }
      return output;
    },
  });
}

function budgetPreviousValues(budget: BudgetView): JsonObject {
  return {
    name: budget.name ?? null,
    categoryIds: budgetCategories(budget),
    periodType: budget.periodType,
    periodStart: isoDay(budget.periodStart),
    periodEnd: isoDay(budget.periodEnd),
    amountLimit: moneyText(budget.amountLimit),
    alertThresholdPct: budget.alertThresholdPct,
    includeChildren: budget.includeChildren,
    rollover: budget.rollover,
    recurring: budget.recurring,
  };
}

type BudgetCategoryRow = { id: string; name?: string };

/** Las categorías del presupuesto como las publica el mapeo de la fachada. */
function budgetCategoryRows(budget: BudgetView): BudgetCategoryRow[] {
  const categories: unknown = budget.categories;
  if (!Array.isArray(categories)) {
    return [];
  }
  return categories.flatMap((category: unknown) => {
    if (category === null || typeof category !== 'object') {
      return [];
    }
    const row = category as Record<string, unknown>;
    if (typeof row.id !== 'string') {
      return [];
    }
    return [
      {
        id: row.id,
        ...(typeof row.name === 'string' ? { name: row.name } : {}),
      },
    ];
  });
}

function budgetCategories(budget: BudgetView): string[] {
  return budgetCategoryRows(budget).flatMap((category) =>
    category.id ? [category.id] : [],
  );
}

function changedBudgetFields(
  input: z.infer<typeof UPDATE_INPUT>,
): BudgetField[] {
  return BUDGET_FIELDS.filter((field) => input[field] !== undefined);
}

function budgetUpdateCommand(
  input: z.infer<typeof UPDATE_INPUT>,
  changed: readonly BudgetField[],
): UpdateBudgetDto {
  const command: UpdateBudgetDto = {};
  for (const field of changed) {
    if (field === 'amountLimit') {
      command.amountLimit = toMoney(input.amountLimit ?? '0').toNumber();
      continue;
    }
    command[field] = input[field] as never;
  }
  if (input.categoryId && input.categoryIds === undefined) {
    command.categoryIds = [input.categoryId];
  }
  return command;
}

function budgetResult(budget: BudgetView): JsonObject {
  return {
    budgetId: budget.id,
    name: budget.name ?? null,
    categoryIds: budgetCategories(budget),
    categoryName: budgetCategoryRows(budget)[0]?.name ?? null,
    periodType: budget.periodType,
    periodStart: isoDay(budget.periodStart),
    periodEnd: isoDay(budget.periodEnd),
    amountLimit: moneyText(budget.amountLimit),
    amountSpent: moneyText(budget.amountSpent),
    alertThresholdPct: budget.alertThresholdPct,
    includeChildren: budget.includeChildren,
    rollover: budget.rollover,
    recurring: budget.recurring,
  };
}

export async function executeBudgetUpdate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPDATE_INPUT.parse(args);
  const current = await runFinanceMutation({
    notFoundCode: 'BUDGET_NOT_FOUND',
    run: () => facade.getBudget(userId, input.budgetId),
  });
  if (input.categoryIds) {
    for (const categoryId of input.categoryIds) {
      await requireOwnedCategory({ facade, userId, categoryId });
    }
  }
  const changed = changedBudgetFields(input);
  const updated = await runFinanceMutation({
    notFoundCode: 'BUDGET_NOT_FOUND',
    run: () =>
      facade.updateBudget(
        userId,
        input.budgetId,
        budgetUpdateCommand(input, changed),
      ),
  });
  return {
    ...budgetResult(updated),
    changed: [...changed],
    previous: budgetPreviousValues(current),
  };
}

export async function previewBudgetUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = UPDATE_INPUT.parse(args);
  const budget = await runFinanceMutation({
    notFoundCode: 'BUDGET_NOT_FOUND',
    run: () => facade.getBudget(ctx.userId, input.budgetId),
  });
  if (input.categoryIds) {
    for (const categoryId of input.categoryIds) {
      await requireOwnedCategory({ facade, userId: ctx.userId, categoryId });
    }
  }
  const changed = changedBudgetFields(input);
  const label =
    budgetCategoryRows(budget)[0]?.name ?? budget.name ?? 'presupuesto';
  const limitDetail =
    input.amountLimit !== undefined
      ? `Tope ${moneyText(budget.amountLimit)} → ${input.amountLimit}`
      : null;
  return financePreview({
    summary:
      changed.length > 0
        ? `Se actualiza el presupuesto de ${label}: ${changed.join(', ')}`
        : `Se revisa el presupuesto de ${label} sin cambios`,
    total: 1,
    examples: [
      {
        label,
        ...(limitDetail ? { detail: limitDetail } : {}),
      },
    ],
    warnings: [],
  });
}

type StoredBudgetUpdate = {
  budgetId: string;
  changed: BudgetField[];
  previous: Record<string, unknown> | null;
};

function storedBudgetUpdate(input: AiActionUndoInput): StoredBudgetUpdate {
  const budgetId = input.payload.budgetId;
  const applied = input.appliedResult ?? input.payload;
  const changed = applied.changed;
  if (typeof budgetId !== 'string' || !Array.isArray(changed)) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no budget changes',
      {},
    );
  }
  return {
    budgetId,
    changed: changed.filter((field): field is BudgetField =>
      BUDGET_FIELDS.includes(field as BudgetField),
    ),
    previous: asObject(applied.previous),
  };
}

function sameBudgetField(
  current: BudgetView,
  field: BudgetField,
  applied: JsonObject,
): boolean {
  if (field === 'amountLimit') {
    return (
      typeof applied.amountLimit === 'string' &&
      toMoney(current.amountLimit).equals(toMoney(applied.amountLimit))
    );
  }
  if (field === 'periodStart' || field === 'periodEnd') {
    return isoDay(current[field]) === applied[field];
  }
  if (field === 'categoryIds') {
    const categories = budgetCategories(current);
    const expected = applied.categoryIds;
    return (
      Array.isArray(expected) &&
      categories.length === expected.length &&
      categories.every((id, index) => id === expected[index])
    );
  }
  if (field === 'name') {
    return (current.name ?? null) === applied.name;
  }
  return current[field] === applied[field];
}

async function findBudget({
  facade,
  userId,
  budgetId,
}: {
  facade: FinanceFacade;
  userId: string;
  budgetId: string;
}): Promise<BudgetView | null> {
  return facade.getBudget(userId, budgetId).catch((error: unknown) => {
    if (error instanceof NotFoundException) {
      return null;
    }
    throw error;
  });
}

export function budgetUpdateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedBudgetUpdate(input);
    const current = await findBudget({
      facade,
      userId: ctx.userId,
      budgetId: stored.budgetId,
    });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asObject(input.appliedResult) ?? {};
    const untouched = stored.changed.every((field) =>
      sameBudgetField(current, field, applied),
    );
    return untouched ? null : 'UNDO_TARGET_CHANGED';
  };
}

function restoreBudgetCommand(
  previous: Record<string, unknown>,
  changed: readonly BudgetField[],
): UpdateBudgetDto {
  const command: UpdateBudgetDto = {};
  for (const field of changed) {
    const value = previous[field];
    if (field === 'amountLimit' && typeof value === 'string') {
      command.amountLimit = toMoney(value).toNumber();
      continue;
    }
    command[field] = value as never;
  }
  return command;
}

export function budgetUpdateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedBudgetUpdate(input);
    if (!stored.previous) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        'The stored action has no previous budget values',
        {},
      );
    }
    await runFinanceMutation({
      notFoundCode: 'BUDGET_NOT_FOUND',
      run: () =>
        facade.updateBudget(
          ctx.userId,
          stored.budgetId,
          restoreBudgetCommand(stored.previous ?? {}, stored.changed),
        ),
    });
    return { budgetId: stored.budgetId, restored: [...stored.changed] };
  };
}
