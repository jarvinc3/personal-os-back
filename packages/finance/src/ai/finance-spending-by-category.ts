import {
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { currentMonth, monthWindow } from './finance-ai-dates';
import { asObject, moneyText } from './finance-ai-views';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

const SPENDING_INPUT = z
  .object({
    month: z
      .string()
      .regex(MONTH_PATTERN)
      .describe(
        'Mes local en formato AAAA-MM. Si se omite, es el mes actual del usuario.',
      )
      .optional(),
  })
  .strict();

const CATEGORY_TOTAL_PROPERTIES: Record<string, JsonObject> = {
  categoryId: { type: ['string', 'null'] },
  name: { type: 'string' },
  total: { type: 'string' },
  share: { type: 'number' },
};

export function spendingByCategoryDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_spending_by_category',
    moduleSlug: 'finance',
    title: 'Consultar el gasto por categoría',
    version: 1,
    description:
      'Devuelve cuánto se gastó en el mes por categoría, de mayor a menor, con el total y su parte del gasto. Responde «¿en qué se me fue el dinero?».',
    input: financeActionInput(SPENDING_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        month: { type: 'string' },
        baseCurrency: { type: 'string' },
        total: { type: 'string' },
        categories: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...CATEGORY_TOTAL_PROPERTIES },
            required: Object.keys(CATEGORY_TOTAL_PROPERTIES),
            additionalProperties: false,
          },
        },
      },
      required: ['month', 'baseCurrency', 'total', 'categories'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.month !== 'string' ||
        typeof output.total !== 'string' ||
        !Array.isArray(output.categories)
      ) {
        throw new Error('Finance spending by category output is invalid');
      }
      return output;
    },
  });
}

type CategoryTotal = {
  categoryId: string | null;
  name: string;
  total: string;
};

/** Parte de cada categoría sobre el gasto del mes, de mayor a menor. */
export function spendingRows(rows: readonly CategoryTotal[]): {
  total: string;
  categories: (CategoryTotal & { share: number })[];
} {
  const total = rows.reduce(
    (sum, row) => sum.plus(toMoney(row.total)),
    toMoney(0),
  );
  const categories = rows
    .map((row) => ({
      categoryId: row.categoryId,
      name: row.name,
      total: moneyText(row.total),
      share: total.isZero()
        ? 0
        : Number(toMoney(row.total).div(total).times(100).toFixed(2)),
    }))
    .sort((left, right) =>
      toMoney(right.total).comparedTo(toMoney(left.total)),
    );
  return { total: moneyText(total), categories };
}

export async function executeSpendingByCategory({
  facade,
  userId,
  timeZone,
  now,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  timeZone: string;
  now: Date;
  args: unknown;
}): Promise<JsonObject> {
  const { month } = SPENDING_INPUT.parse(args);
  const resolvedMonth = month ?? currentMonth(timeZone, now);
  const window = monthWindow({ month: resolvedMonth, timeZone });
  const [baseCurrency, rows] = await Promise.all([
    facade.getBaseCurrency(userId),
    facade.getSpendingByCategory(userId, window.from, window.to),
  ]);
  const spending = spendingRows(rows);
  return {
    month: resolvedMonth,
    baseCurrency,
    total: spending.total,
    categories: spending.categories,
  };
}
