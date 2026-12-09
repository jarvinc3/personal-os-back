import { NotFoundException } from '@nestjs/common';
import {
  AiCapabilityError,
  defineAiAction,
  type AiActionHandler,
  type AiActionUndoBlock,
  type AiActionUndoCheck,
  type AiActionUndoCheckBatch,
  type AiActionUndoCheckItem,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { isoDay } from '../shared/domain/local-day';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CATEGORY_NAME_MAX_CHARS = 80;
const REASON_MAX_CHARS = 160;

const UPDATE_LIMIT_INPUT = z
  .object({
    budgetId: z
      .string()
      .uuid()
      .describe('Id del presupuesto que devolvió finance_budget_overview.'),
    categoryName: z
      .string()
      .trim()
      .min(1)
      .max(CATEGORY_NAME_MAX_CHARS)
      .describe('Nombre de la categoría del presupuesto.'),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .describe('Moneda base del usuario, tal como la devolvió la vista.'),
    spentAmount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Gasto del periodo al proponer, con dos decimales.'),
    currentLimit: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Tope vigente del presupuesto, con dos decimales.'),
    proposedLimit: z
      .string()
      .regex(MONEY_PATTERN)
      .describe(
        'Tope nuevo, con dos decimales, mayor que cero y distinto del vigente.',
      ),
    periodStart: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Primer día del periodo (AAAA-MM-DD).'),
    periodEnd: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Último día del periodo (AAAA-MM-DD).'),
    reason: z
      .string()
      .trim()
      .min(1)
      .max(REASON_MAX_CHARS)
      .describe(
        'Una frase corta, en español, que explique por qué conviene el cambio.',
      ),
  })
  .strict()
  .refine(
    (value) => toMoney(value.proposedLimit).greaterThan(0),
    'El tope nuevo debe ser mayor que cero',
  )
  .refine(
    (value) =>
      !toMoney(value.proposedLimit).equals(toMoney(value.currentLimit)),
    'El tope nuevo debe ser distinto del vigente',
  );

const UPDATE_LIMIT_RESULT_PROPERTIES = {
  budgetId: { type: 'string' },
  categoryName: { type: 'string' },
  currency: { type: 'string' },
  previousLimit: { type: 'string' },
  limitAmount: { type: 'string' },
  spentAmount: { type: 'string' },
  percentUsed: { type: 'number' },
  periodStart: { type: 'string' },
  periodEnd: { type: 'string' },
} as const;

export function budgetUpdateLimitDefinition({
  handler,
  undo,
  undoCheck,
  undoCheckBatch,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
  undoCheckBatch: AiActionUndoCheckBatch;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_budget_update_limit',
    moduleSlug: 'finance',
    title: 'Cambiar el tope de un presupuesto',
    version: 1,
    description:
      'Propone cambiar el tope de un presupuesto de una categoría para su periodo actual. No aplica el cambio: queda pendiente de que el usuario lo confirme. Copia categoryName, currency, spentAmount, currentLimit, periodStart y periodEnd exactamente como los devolvió finance_budget_overview: no los inventes ni los recalcules.',
    input: financeActionInput(UPDATE_LIMIT_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...UPDATE_LIMIT_RESULT_PROPERTIES },
      required: Object.keys(UPDATE_LIMIT_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: 'USER_PREFERENCE',
    handler,
    undo,
    undoCheck,
    undoCheckBatch,
    validateOutput(value) {
      const output = value as JsonObject | null;
      if (
        !output ||
        typeof output.budgetId !== 'string' ||
        typeof output.limitAmount !== 'string'
      ) {
        throw new Error('Finance budget limit output is invalid');
      }
      return output;
    },
  });
}

export async function executeBudgetUpdateLimit({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPDATE_LIMIT_INPUT.parse(args);
  const current = await readOwnedBudget({
    facade,
    userId,
    budgetId: input.budgetId,
  });
  const baseCurrency = await facade.getBaseCurrency(userId);
  assertBudgetCurrency({
    baseCurrency,
    proposedCurrency: input.currency,
    budgetId: input.budgetId,
  });
  assertLimitUnchanged({
    storedLimit: current.amountLimit,
    proposedCurrentLimit: input.currentLimit,
    budgetId: input.budgetId,
  });

  const updated = await facade.updateBudget(userId, input.budgetId, {
    // El DTO de presupuestos del API público recibe el tope como número; el
    // valor ya viene validado con dos decimales y no pasa por aritmética.
    amountLimit: toMoney(input.proposedLimit).toNumber(),
  });
  return updateLimitOutput({
    updated,
    baseCurrency,
    previousLimit: current.amountLimit,
    fallbackCategoryName: input.categoryName,
  });
}

/** El presupuesto guarda montos en la moneda base del usuario. */
function assertBudgetCurrency({
  baseCurrency,
  proposedCurrency,
  budgetId,
}: {
  baseCurrency: string;
  proposedCurrency: string;
  budgetId: string;
}): void {
  if (baseCurrency === proposedCurrency) {
    return;
  }
  throw new AiCapabilityError(
    'BUDGET_CURRENCY_MISMATCH',
    `The budget uses ${baseCurrency} and the action proposed ${proposedCurrency}`,
    { budgetId },
  );
}

/**
 * El usuario confirmó una tarjeta con un tope concreto. Si el presupuesto ya
 * cambió, el cambio confirmado dejaría de corresponder con lo que vio.
 */
function assertLimitUnchanged({
  storedLimit,
  proposedCurrentLimit,
  budgetId,
}: {
  storedLimit: string;
  proposedCurrentLimit: string;
  budgetId: string;
}): void {
  const limit = toMoney(storedLimit);
  if (limit.equals(toMoney(proposedCurrentLimit))) {
    return;
  }
  throw new AiCapabilityError(
    'BUDGET_LIMIT_CHANGED',
    `The budget limit is ${limit.toFixed(2)}, not ${proposedCurrentLimit}`,
    { budgetId },
  );
}

function updateLimitOutput({
  updated,
  baseCurrency,
  previousLimit,
  fallbackCategoryName,
}: {
  updated: Awaited<ReturnType<FinanceFacade['updateBudget']>>;
  baseCurrency: string;
  previousLimit: string;
  fallbackCategoryName: string;
}): JsonObject {
  const spent = toMoney(updated.amountSpent);
  const newLimit = toMoney(updated.amountLimit);
  return {
    budgetId: updated.id,
    categoryName:
      updated.category?.name ?? updated.name ?? fallbackCategoryName,
    currency: baseCurrency,
    previousLimit: toMoney(previousLimit).toFixed(2),
    limitAmount: newLimit.toFixed(2),
    spentAmount: spent.toFixed(2),
    percentUsed: newLimit.isZero()
      ? 0
      : Number(spent.div(newLimit).times(100).toFixed(2)),
    periodStart: isoDay(updated.periodStart),
    periodEnd: isoDay(updated.periodEnd),
  };
}

/** Un presupuesto ajeno o inexistente nunca llega a modificarse. */
async function readOwnedBudget({
  facade,
  userId,
  budgetId,
}: {
  facade: FinanceFacade;
  userId: string;
  budgetId: string;
}): Promise<Awaited<ReturnType<FinanceFacade['getBudget']>>> {
  try {
    return await facade.getBudget(userId, budgetId);
  } catch (error) {
    if (error instanceof NotFoundException) {
      throw new AiCapabilityError(
        'BUDGET_NOT_FOUND',
        `Budget ${budgetId} does not belong to the user`,
        { budgetId },
      );
    }
    throw error;
  }
}

/**
 * El tope que hay que volver a poner: el que la acción leyó antes de cambiarlo.
 * El payload ya pasó por el esquema del dominio al proponerse.
 */
function restorableLimit({
  payload,
  appliedResult,
}: AiActionUndoInput): string {
  const previousLimit = appliedResult?.previousLimit ?? payload.currentLimit;
  if (typeof previousLimit !== 'string') {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_OUTPUT',
      'The stored action has no previous limit',
      { budgetId: payload.budgetId },
    );
  }
  return previousLimit;
}

/** El tope que dejó la acción; `null` si el payload no lo trae. */
function storedAppliedLimit({
  payload,
  appliedResult,
}: AiActionUndoInput): string | null {
  const limitAmount = appliedResult?.limitAmount ?? payload.proposedLimit;
  if (typeof limitAmount !== 'string') {
    return null;
  }
  return limitAmount;
}

/** El tope que dejó la acción; es lo que tiene que seguir ahí para deshacer. */
function appliedLimit(input: AiActionUndoInput): string {
  const limitAmount = storedAppliedLimit(input);
  if (limitAmount === null) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_OUTPUT',
      'The stored action has no applied limit',
      { budgetId: input.payload.budgetId },
    );
  }
  return limitAmount;
}

/** El presupuesto guardado en el payload; `null` si no lo trae. */
function storedBudgetId(payload: JsonObject): string | null {
  const budgetId = payload.budgetId;
  if (typeof budgetId !== 'string' || !budgetId) {
    return null;
  }
  return budgetId;
}

function undoBudgetId(payload: JsonObject): string {
  const budgetId = storedBudgetId(payload);
  if (budgetId === null) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no budgetId',
      {},
    );
  }
  return budgetId;
}

/**
 * El veredicto de un presupuesto ya leído: sin fila, el registro ya no existe;
 * con otro tope, alguien lo cambió después de la acción.
 */
function budgetUndoBlocker(
  storedLimit: string | undefined,
  appliedLimitAmount: string,
): AiActionUndoBlock | null {
  if (storedLimit === undefined) {
    return 'UNDO_TARGET_MISSING';
  }
  return toMoney(storedLimit).equals(toMoney(appliedLimitAmount))
    ? null
    : 'UNDO_TARGET_CHANGED';
}

/**
 * Deshacer un cambio de tope solo procede si el presupuesto sigue con el tope
 * que dejó la acción: un cambio posterior se respeta y se informa.
 */
export function budgetUpdateLimitUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const budget = await facade
      .getBudget(ctx.userId, undoBudgetId(input.payload))
      .catch((error: unknown) => {
        if (error instanceof NotFoundException) {
          return null;
        }
        throw error;
      });
    return budgetUndoBlocker(budget?.amountLimit, appliedLimit(input));
  };
}

/** Una fila a comparar: el presupuesto y el tope que dejó la acción. */
type BudgetLimitRow = {
  actionId: string;
  budgetId: string;
  appliedLimit: string;
};

/**
 * Las filas de la página que se pueden comparar. Una sin presupuesto o sin tope
 * guardado se queda fuera: no hay nada que comprobar en ella y el historial la
 * publica como no comprobable.
 */
function budgetLimitRows(
  items: readonly AiActionUndoCheckItem[],
): BudgetLimitRow[] {
  const rows: BudgetLimitRow[] = [];
  for (const item of items) {
    const budgetId = storedBudgetId(item.input.payload);
    const appliedLimitAmount = storedAppliedLimit(item.input);
    if (budgetId === null || appliedLimitAmount === null) {
      continue;
    }
    rows.push({
      actionId: item.actionId,
      budgetId,
      appliedLimit: appliedLimitAmount,
    });
  }
  return rows;
}

/**
 * La misma comprobación para una página: lee el tope de todos los presupuestos
 * afectados en una sola consulta, sin el gasto del periodo, y compara en
 * memoria.
 */
export function budgetUpdateLimitUndoCheckBatch({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheckBatch {
  return async (ctx, items) => {
    const rows = budgetLimitRows(items);
    const limits = await facade.lookupBudgetLimits(ctx.userId, [
      ...new Set(rows.map((row) => row.budgetId)),
    ]);
    return new Map(
      rows.map(
        (row) =>
          [
            row.actionId,
            budgetUndoBlocker(limits.get(row.budgetId), row.appliedLimit),
          ] as const,
      ),
    );
  };
}

/** La inversa: devuelve el presupuesto al tope que tenía antes de la acción. */
export function budgetUpdateLimitUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const budgetId = undoBudgetId(input.payload);
    const appliedLimitAmount = appliedLimit(input);
    const updated = await facade.updateBudget(ctx.userId, budgetId, {
      amountLimit: toMoney(restorableLimit(input)).toNumber(),
    });
    return {
      budgetId,
      restoredLimit: toMoney(updated.amountLimit).toFixed(2),
      undoneLimit: toMoney(appliedLimitAmount).toFixed(2),
    };
  };
}
