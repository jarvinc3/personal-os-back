import {
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { toMoney, type MoneyLike } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import {
  READ_CURSOR_INPUT,
  READ_LIMIT_INPUT,
  readPageQuery,
} from './finance-ai-pagination';
import { withDomainNotFound } from './finance-ai-targets';
import {
  asObject,
  categoryNameMap,
  dateTimeText,
  dayText,
  moneyText,
  transactionView,
} from './finance-ai-views';

const BUDGET_TARGET_INPUT = z
  .object({
    budgetId: z
      .string()
      .uuid()
      .describe('Id de un presupuesto que devolvió finance_budget_overview.'),
  })
  .strict();

const BUDGET_TRANSACTIONS_INPUT = z
  .object({
    budgetId: z
      .string()
      .uuid()
      .describe('Id de un presupuesto que devolvió finance_budget_overview.'),
    limit: READ_LIMIT_INPUT,
    cursor: READ_CURSOR_INPUT,
  })
  .strict();

type BudgetCategoryLike = {
  id: string;
  name: string;
};

type BudgetDetailLike = {
  id: string;
  name: string | null;
  categoryId: string | null;
  category: { name: string } | null;
  categories?: readonly BudgetCategoryLike[];
  includeChildren: boolean;
  rollover: string;
  recurring: boolean;
  periodType: string;
  periodStart: Date;
  periodEnd: Date;
  amountLimit: MoneyLike;
  carriedOver: MoneyLike;
  /** `mapBudget` lo calcula cuando la fila trae el arrastre. */
  effectiveLimit?: MoneyLike;
  amountSpent: MoneyLike;
  alertThresholdPct: number;
  createdAt: Date | string;
  updatedAt: Date | string;
};

type BudgetTransactionsPage = Awaited<
  ReturnType<FinanceFacade['getBudgetTransactions']>
>;

const BUDGET_DETAIL_PROPERTIES: Record<string, JsonObject> = {
  budgetId: { type: 'string' },
  name: { type: ['string', 'null'] },
  categoryId: { type: ['string', 'null'] },
  categoryName: { type: ['string', 'null'] },
  categories: {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        categoryId: { type: 'string' },
        name: { type: 'string' },
      },
      required: ['categoryId', 'name'],
      additionalProperties: false,
    },
  },
  includeChildren: { type: 'boolean' },
  rollover: { type: 'string' },
  recurring: { type: 'boolean' },
  periodType: { type: 'string' },
  periodStart: { type: 'string' },
  periodEnd: { type: 'string' },
  amountLimit: { type: 'string' },
  carriedOver: { type: 'string' },
  effectiveLimit: { type: 'string' },
  amountSpent: { type: 'string' },
  alertThresholdPct: { type: 'number' },
  percentUsed: { type: 'number' },
  isOverLimit: { type: 'boolean' },
  createdAt: { type: ['string', 'null'] },
  updatedAt: { type: ['string', 'null'] },
};

export function budgetGetDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_budget_get',
    moduleSlug: 'finance',
    title: 'Ver el detalle de un presupuesto',
    version: 1,
    description:
      'Devuelve un presupuesto propio con su tope, lo gastado, el tope efectivo, el porcentaje usado, sus categorías y su periodo. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(BUDGET_TARGET_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...BUDGET_DETAIL_PROPERTIES },
      required: Object.keys(BUDGET_DETAIL_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.budgetId !== 'string' ||
        typeof output.amountLimit !== 'string'
      ) {
        throw new Error('Finance budget detail output is invalid');
      }
      return output;
    },
  });
}

export function budgetTransactionsDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_budget_transactions',
    moduleSlug: 'finance',
    title: 'Ver los movimientos de un presupuesto',
    version: 1,
    description:
      'Devuelve una página de los movimientos confirmados que cuentan para un presupuesto propio, con sus subcategorías si el presupuesto las incluye. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(BUDGET_TRANSACTIONS_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        budgetId: { type: 'string' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              transactionId: { type: 'string' },
              date: { type: 'string' },
              type: { type: 'string' },
              amount: { type: 'string' },
              currency: { type: 'string' },
              status: { type: 'string' },
              merchant: { type: ['string', 'null'] },
              description: { type: ['string', 'null'] },
              categoryId: { type: ['string', 'null'] },
              categoryName: { type: ['string', 'null'] },
              accountId: { type: ['string', 'null'] },
              accountName: { type: ['string', 'null'] },
              cardId: { type: ['string', 'null'] },
              cardName: { type: ['string', 'null'] },
              transferToAccountName: { type: ['string', 'null'] },
              transferToCardName: { type: ['string', 'null'] },
            },
            required: [
              'transactionId',
              'date',
              'type',
              'amount',
              'currency',
              'status',
              'merchant',
              'description',
              'categoryId',
              'categoryName',
              'accountId',
              'accountName',
              'cardId',
              'cardName',
              'transferToAccountName',
              'transferToCardName',
            ],
            additionalProperties: false,
          },
        },
        nextCursor: { type: ['string', 'null'] },
        hasMore: { type: 'boolean' },
      },
      required: ['budgetId', 'items', 'nextCursor', 'hasMore'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.budgetId !== 'string' ||
        !Array.isArray(output.items)
      ) {
        throw new Error('Finance budget transactions output is invalid');
      }
      return output;
    },
  });
}

export async function executeBudgetGet({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { budgetId } = BUDGET_TARGET_INPUT.parse(args);
  const budget = await withDomainNotFound({
    code: 'BUDGET_NOT_FOUND',
    run: () => facade.getBudget(userId, budgetId),
  });
  return budgetDetailView(budget);
}

export async function executeBudgetTransactions({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = BUDGET_TRANSACTIONS_INPUT.parse(args);
  const page = await withDomainNotFound({
    code: 'BUDGET_NOT_FOUND',
    run: () =>
      facade.getBudgetTransactions(
        userId,
        input.budgetId,
        readPageQuery(input),
      ),
  });
  const categories = categoryNameMap(await facade.listCategories(userId));
  return budgetTransactionsView({
    budgetId: input.budgetId,
    page,
    categories,
  });
}

function budgetTransactionsView({
  budgetId,
  page,
  categories,
}: {
  budgetId: string;
  page: BudgetTransactionsPage;
  categories: ReadonlyMap<string, string>;
}): JsonObject {
  return {
    budgetId,
    items: page.items.map((row) =>
      transactionView({
        row,
        categoryName: row.categoryId
          ? (categories.get(row.categoryId) ?? null)
          : null,
      }),
    ),
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  };
}

function budgetDetailView(budget: BudgetDetailLike): JsonObject {
  if (!budget.categories) {
    throw new Error('Finance budget detail has no categories');
  }
  const spent = toMoney(budget.amountSpent);
  const limit = toMoney(budget.effectiveLimit ?? budget.amountLimit);
  return {
    budgetId: budget.id,
    name: budget.category?.name ?? budget.name,
    categoryId: budget.categoryId,
    categoryName: budget.category?.name ?? budget.name,
    categories: budget.categories.map((entry) => ({
      categoryId: entry.id,
      name: entry.name,
    })),
    includeChildren: budget.includeChildren,
    rollover: budget.rollover,
    recurring: budget.recurring,
    periodType: budget.periodType,
    periodStart: dayText(budget.periodStart),
    periodEnd: dayText(budget.periodEnd),
    amountLimit: moneyText(budget.amountLimit),
    carriedOver: moneyText(budget.carriedOver),
    effectiveLimit: limit.toFixed(2),
    amountSpent: spent.toFixed(2),
    alertThresholdPct: budget.alertThresholdPct,
    percentUsed: limit.isZero()
      ? 0
      : Number(spent.div(limit).times(100).toFixed(2)),
    isOverLimit: spent.greaterThan(limit),
    createdAt: dateTimeText(budget.createdAt),
    updatedAt: dateTimeText(budget.updatedAt),
  };
}
