import {
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import type { ListTransactionsQuery } from '../ledger/application/commands/ledger.commands';
import { FIN_TRANSACTION_STATUSES } from '../shared/domain/transaction-status';
import { financeActionInput } from './finance-action-input';
import {
  localDayEndOf,
  localDayStartOf,
  monthWindow,
} from './finance-ai-dates';
import { requireOwnedTransaction } from './finance-ai-targets';
import {
  categoryNameMap,
  transactionView,
  transactionViewSchema,
  validateTransactionView,
  type MappedTransactionLike,
} from './finance-ai-views';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SEARCH_MAX_CHARS = 80;

/** Tipos de movimiento que la web admite en la lista. */
const LISTABLE_TYPES = [
  'DEBIT',
  'CREDIT',
  'TRANSFER',
  'ADJUSTMENT',
  'CARD_PAYMENT',
] as const;

/** Techo de la página: más movimientos inflan el contexto sin responder mejor. */
const DEFAULT_PAGE = 20;
const MAX_PAGE = 50;

const LIST_INPUT = z
  .object({
    month: z
      .string()
      .regex(MONTH_PATTERN)
      .describe(
        'Mes local en formato AAAA-MM. Úsalo en vez de dateFrom y dateTo para «este mes».',
      )
      .optional(),
    dateFrom: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Primer día del rango (AAAA-MM-DD), inclusive.')
      .optional(),
    dateTo: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Último día del rango (AAAA-MM-DD), inclusive.')
      .optional(),
    accountId: z
      .string()
      .uuid()
      .describe('Id de cuenta que devolvió finance_account_list.')
      .optional(),
    cardId: z
      .string()
      .uuid()
      .describe('Id de tarjeta que devolvió finance_card_list.')
      .optional(),
    categoryId: z
      .string()
      .uuid()
      .describe('Id de categoría que devolvió finance_category_list.')
      .optional(),
    type: z
      .enum(LISTABLE_TYPES)
      .describe(
        'DEBIT es gasto, CREDIT es ingreso; TRANSFER es una transferencia y CARD_PAYMENT un pago de tarjeta.',
      )
      .optional(),
    status: z.enum(FIN_TRANSACTION_STATUSES).optional(),
    search: z
      .string()
      .trim()
      .min(1)
      .max(SEARCH_MAX_CHARS)
      .describe('Texto libre para buscar por comercio o descripción.')
      .optional(),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE)
      .describe('Movimientos que quieres ver como máximo.')
      .optional(),
  })
  .strict()
  .refine(
    (value) => !(value.month && (value.dateFrom || value.dateTo)),
    'Usa month o el rango de fechas, no los dos',
  );

const GET_INPUT = z
  .object({
    transactionId: z
      .string()
      .uuid()
      .describe('Id de un movimiento que devolvió finance_transaction_list.'),
  })
  .strict();

export function transactionListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_transaction_list',
    moduleSlug: 'finance',
    title: 'Listar y buscar movimientos',
    version: 1,
    description:
      'Devuelve los movimientos del usuario con sus filtros de fecha, cuenta, tarjeta, categoría, tipo, estado y texto. Úsala antes de categorizar, confirmar o comentar un movimiento concreto, y para responder qué gastó y cuándo.',
    input: financeActionInput(LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        month: { type: ['string', 'null'] },
        items: { type: 'array', items: transactionViewSchema() },
        nextCursor: { type: ['string', 'null'] },
        hasMore: { type: 'boolean' },
      },
      required: ['month', 'items', 'nextCursor', 'hasMore'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = value as JsonObject | null;
      if (!output || !Array.isArray(output.items)) {
        throw new Error('Finance transaction list output is invalid');
      }
      output.items.forEach(validateTransactionView);
      return output;
    },
  });
}

export function transactionGetDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_transaction_get',
    moduleSlug: 'finance',
    title: 'Ver un movimiento',
    version: 1,
    description:
      'Devuelve un movimiento propio por su id, con cuenta, tarjeta, categoría, estado e importe. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(GET_INPUT),
    outputSchema: transactionViewSchema(),
    effect: 'READ',
    handler,
    validateOutput: validateTransactionView,
  });
}

export async function executeTransactionList({
  facade,
  userId,
  timeZone,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  timeZone: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = LIST_INPUT.parse(args);
  const window = input.month
    ? monthWindow({ month: input.month, timeZone })
    : null;
  const from = input.dateFrom
    ? localDayStartOf({ day: input.dateFrom, timeZone })
    : window?.from;
  const to = input.dateTo
    ? localDayEndOf({ day: input.dateTo, timeZone })
    : window?.to;
  const page = await facade.listTransactions(
    userId,
    transactionQuery({ input, from, to }),
  );
  const rows: readonly MappedTransactionLike[] = page.items;
  const categoryNames = categoryNameMap(await facade.listCategories(userId));
  return {
    month: input.month ?? null,
    items: rows.map((row) =>
      transactionView({
        row,
        categoryName: categoryNameOf(row, categoryNames),
      }),
    ),
    nextCursor: page.nextCursor ?? null,
    hasMore: page.hasMore,
  };
}

/** Lo que el agente pidió, traducido a la consulta del libro. */
function transactionQuery({
  input,
  from,
  to,
}: {
  input: z.infer<typeof LIST_INPUT>;
  from?: string;
  to?: string;
}): ListTransactionsQuery {
  return {
    limit: input.limit ?? DEFAULT_PAGE,
    ...(from ? { dateFrom: from } : {}),
    ...(to ? { dateTo: to } : {}),
    ...(input.accountId ? { accountId: input.accountId } : {}),
    ...(input.cardId ? { cardId: input.cardId } : {}),
    ...(input.categoryId ? { categoryId: input.categoryId } : {}),
    ...(input.type ? { type: input.type } : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.search ? { search: input.search } : {}),
  };
}

export async function executeTransactionGet({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { transactionId } = GET_INPUT.parse(args);
  const row = await requireOwnedTransaction({ facade, userId, transactionId });
  const categoryNames = categoryNameMap(await facade.listCategories(userId));
  return transactionView({
    row,
    categoryName: categoryNameOf(row, categoryNames),
  });
}

function categoryNameOf(
  row: MappedTransactionLike,
  categoryNames: ReadonlyMap<string, string>,
): string | null {
  return row.categoryId ? (categoryNames.get(row.categoryId) ?? null) : null;
}
