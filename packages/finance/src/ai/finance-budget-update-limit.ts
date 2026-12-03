import { NotFoundException } from '@nestjs/common';
import {
  AiCapabilityError,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { isoDay } from '../shared/domain/local-day';
import { toMoney } from '../shared/domain/money';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CATEGORY_NAME_MAX_CHARS = 80;
const REASON_MAX_CHARS = 160;

const UPDATE_LIMIT_INPUT = z
  .object({
    budgetId: z.string().uuid(),
    categoryName: z.string().trim().min(1).max(CATEGORY_NAME_MAX_CHARS),
    currency: z.string().regex(/^[A-Z]{3}$/),
    spentAmount: z.string().regex(MONEY_PATTERN),
    currentLimit: z.string().regex(MONEY_PATTERN),
    proposedLimit: z.string().regex(MONEY_PATTERN),
    periodStart: z.string().regex(DATE_ONLY_PATTERN),
    periodEnd: z.string().regex(DATE_ONLY_PATTERN),
    reason: z.string().trim().min(1).max(REASON_MAX_CHARS),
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

const UPDATE_LIMIT_PROPERTIES = {
  budgetId: { type: 'string', format: 'uuid' },
  categoryName: { type: 'string' },
  currency: { type: 'string' },
  spentAmount: { type: 'string' },
  currentLimit: { type: 'string' },
  proposedLimit: { type: 'string' },
  periodStart: { type: 'string' },
  periodEnd: { type: 'string' },
  reason: { type: 'string' },
} as const;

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

export function budgetUpdateLimitDefinition(): AiCapabilityDefinition {
  return {
    id: 'finance_budget_update_limit',
    moduleSlug: 'finance',
    version: 1,
    description:
      'Propone cambiar el tope de un presupuesto de una categoría para su periodo actual. No aplica el cambio: queda pendiente de que el usuario lo confirme. Copia categoryName, currency, spentAmount, currentLimit, periodStart y periodEnd exactamente como los devolvió finance_budget_overview: no los inventes ni los recalcules.',
    inputSchema: {
      type: 'object',
      properties: {
        budgetId: {
          type: 'string',
          format: 'uuid',
          description:
            'Id del presupuesto que devolvió finance_budget_overview.',
        },
        categoryName: {
          type: 'string',
          description: 'Nombre de la categoría del presupuesto.',
        },
        currency: {
          type: 'string',
          pattern: '^[A-Z]{3}$',
          description:
            'Moneda base del usuario, tal como la devolvió la vista.',
        },
        spentAmount: {
          type: 'string',
          description: 'Gasto del periodo al proponer, con dos decimales.',
        },
        currentLimit: {
          type: 'string',
          description: 'Tope vigente del presupuesto, con dos decimales.',
        },
        proposedLimit: {
          type: 'string',
          description:
            'Tope nuevo, con dos decimales, mayor que cero y distinto del vigente.',
        },
        periodStart: {
          type: 'string',
          description: 'Primer día del periodo (AAAA-MM-DD).',
        },
        periodEnd: {
          type: 'string',
          description: 'Último día del periodo (AAAA-MM-DD).',
        },
        reason: {
          type: 'string',
          description:
            'Una frase corta, en español, que explique por qué conviene el cambio.',
        },
      },
      required: Object.keys(UPDATE_LIMIT_PROPERTIES),
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { ...UPDATE_LIMIT_RESULT_PROPERTIES },
      required: Object.keys(UPDATE_LIMIT_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    validateInput(value) {
      return UPDATE_LIMIT_INPUT.parse(value);
    },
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
  };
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
