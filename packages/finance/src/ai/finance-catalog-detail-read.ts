import {
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { financeActionInput } from './finance-action-input';
import {
  READ_CURSOR_INPUT,
  READ_LIMIT_INPUT,
  readPageQuery,
} from './finance-ai-pagination';
import { withDomainNotFound } from './finance-ai-targets';
import {
  asObject,
  dateTimeText,
  dayText,
  moneyText,
  nullableMoneyText,
} from './finance-ai-views';

const ACCOUNT_TARGET_INPUT = z
  .object({
    accountId: z
      .string()
      .uuid()
      .describe('Id de una cuenta que devolvió finance_account_list.'),
  })
  .strict();

const ACCOUNT_HISTORY_INPUT = z
  .object({
    accountId: z
      .string()
      .uuid()
      .describe('Id de una cuenta que devolvió finance_account_list.'),
    limit: READ_LIMIT_INPUT,
    cursor: READ_CURSOR_INPUT,
  })
  .strict();

const CARD_TARGET_INPUT = z
  .object({
    cardId: z
      .string()
      .uuid()
      .describe('Id de una tarjeta que devolvió finance_card_list.'),
  })
  .strict();

const CARD_HISTORY_INPUT = z
  .object({
    cardId: z
      .string()
      .uuid()
      .describe('Id de una tarjeta que devolvió finance_card_list.'),
    limit: READ_LIMIT_INPUT,
    cursor: READ_CURSOR_INPUT,
  })
  .strict();

const EMPTY_INPUT = z.object({}).strict();

const ACCOUNT_DETAIL_PROPERTIES: Record<string, JsonObject> = {
  accountId: { type: 'string' },
  name: { type: 'string' },
  type: { type: 'string' },
  currency: { type: 'string' },
  balance: { type: 'string' },
  earmarkedAmount: { type: 'string' },
  freeBalance: { type: 'string' },
  institutionId: { type: ['string', 'null'] },
  institutionName: { type: ['string', 'null'] },
  accountNumberLast4: { type: ['string', 'null'] },
  isDefaultForInstitution: { type: 'boolean' },
  isActive: { type: 'boolean' },
  createdAt: { type: ['string', 'null'] },
  updatedAt: { type: ['string', 'null'] },
};

const CARD_BALANCE_PROPERTIES: Record<string, JsonObject> = {
  currency: { type: 'string' },
  balance: { type: 'string' },
  creditLimit: { type: ['string', 'null'] },
  availableCredit: { type: ['string', 'null'] },
};

const CARD_DETAIL_PROPERTIES: Record<string, JsonObject> = {
  cardId: { type: 'string' },
  name: { type: 'string' },
  type: { type: 'string' },
  network: { type: ['string', 'null'] },
  lastFour: { type: ['string', 'null'] },
  institutionId: { type: 'string' },
  institutionName: { type: ['string', 'null'] },
  accountId: { type: ['string', 'null'] },
  accountName: { type: ['string', 'null'] },
  statementClosingDay: { type: ['number', 'null'] },
  paymentDueDay: { type: ['number', 'null'] },
  nextStatementDate: { type: ['string', 'null'] },
  nextPaymentDueDate: { type: ['string', 'null'] },
  isActive: { type: 'boolean' },
  balances: {
    type: 'array',
    items: {
      type: 'object',
      properties: { ...CARD_BALANCE_PROPERTIES },
      required: Object.keys(CARD_BALANCE_PROPERTIES),
      additionalProperties: false,
    },
  },
};

const HISTORY_ITEM_PROPERTIES: Record<string, JsonObject> = {
  historyId: { type: 'string' },
  kind: { type: 'string' },
  at: { type: 'string' },
  amount: { type: ['string', 'null'] },
  currency: { type: ['string', 'null'] },
  payload: { type: 'object', additionalProperties: true },
};

const HISTORY_PAGE_PROPERTIES: Record<string, JsonObject> = {
  items: {
    type: 'array',
    items: {
      type: 'object',
      properties: { ...HISTORY_ITEM_PROPERTIES },
      required: Object.keys(HISTORY_ITEM_PROPERTIES),
      additionalProperties: false,
    },
  },
  nextCursor: { type: ['string', 'null'] },
  hasMore: { type: 'boolean' },
};

export function accountGetDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_account_get',
    moduleSlug: 'finance',
    title: 'Ver el detalle de una cuenta',
    version: 1,
    description:
      'Devuelve una cuenta propia con su saldo, saldo libre, lo apartado, institución y número parcial. Úsala para responder el detalle de un producto concreto. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(ACCOUNT_TARGET_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...ACCOUNT_DETAIL_PROPERTIES },
      required: Object.keys(ACCOUNT_DETAIL_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.accountId !== 'string' ||
        typeof output.name !== 'string'
      ) {
        throw new Error('Finance account detail output is invalid');
      }
      return output;
    },
  });
}

export function accountHistoryDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_account_history',
    moduleSlug: 'finance',
    title: 'Ver el historial de una cuenta',
    version: 1,
    description:
      'Devuelve la cronología paginada de una cuenta propia: ajustes de saldo y cambios de límite o datos del producto. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(ACCOUNT_HISTORY_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        accountId: { type: 'string' },
        ...HISTORY_PAGE_PROPERTIES,
      },
      required: ['accountId', ...Object.keys(HISTORY_PAGE_PROPERTIES)],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.accountId !== 'string' ||
        !Array.isArray(output.items)
      ) {
        throw new Error('Finance account history output is invalid');
      }
      return output;
    },
  });
}

export function cardGetDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_card_get',
    moduleSlug: 'finance',
    title: 'Ver el detalle de una tarjeta',
    version: 1,
    description:
      'Devuelve una tarjeta propia con su red, últimos cuatro, fechas del ciclo, cuenta de débito y saldos por moneda. Úsala para responder el detalle de una tarjeta concreta. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(CARD_TARGET_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...CARD_DETAIL_PROPERTIES },
      required: Object.keys(CARD_DETAIL_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.cardId !== 'string' ||
        !Array.isArray(output.balances)
      ) {
        throw new Error('Finance card detail output is invalid');
      }
      return output;
    },
  });
}

export function cardHistoryDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_card_history',
    moduleSlug: 'finance',
    title: 'Ver el historial de una tarjeta',
    version: 1,
    description:
      'Devuelve la cronología paginada de una tarjeta propia: ajustes de saldo y cambios de límite o datos del producto. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(CARD_HISTORY_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        cardId: { type: 'string' },
        ...HISTORY_PAGE_PROPERTIES,
      },
      required: ['cardId', ...Object.keys(HISTORY_PAGE_PROPERTIES)],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.cardId !== 'string' ||
        !Array.isArray(output.items)
      ) {
        throw new Error('Finance card history output is invalid');
      }
      return output;
    },
  });
}

export function currencyListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_currency_list',
    moduleSlug: 'finance',
    title: 'Listar las monedas disponibles',
    version: 1,
    description:
      'Devuelve las monedas ISO 4217 que Finanzas conoce: las que tienen tasas guardadas, las del proveedor de tasas y las de respaldo. Úsala para responder qué monedas puede usar el usuario.',
    input: financeActionInput(EMPTY_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        currencies: { type: 'array', items: { type: 'string' } },
      },
      required: ['currencies'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.currencies)) {
        throw new Error('Finance currency list output is invalid');
      }
      return output;
    },
  });
}

type AccountDetailRow = Awaited<ReturnType<FinanceFacade['getAccount']>>;
type CardDetailRow = Awaited<ReturnType<FinanceFacade['getCard']>>;
type InstrumentHistoryPage = Awaited<
  ReturnType<FinanceFacade['getAccountHistory']>
>;
type InstrumentHistoryItem = InstrumentHistoryPage['items'][number];

export async function executeAccountGet({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { accountId } = ACCOUNT_TARGET_INPUT.parse(args);
  const account = await withDomainNotFound({
    code: 'ACCOUNT_OR_CARD_NOT_FOUND',
    run: () => facade.getAccount(userId, accountId),
  });
  return accountDetailView(account);
}

export async function executeAccountHistory({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = ACCOUNT_HISTORY_INPUT.parse(args);
  const page = await withDomainNotFound({
    code: 'ACCOUNT_OR_CARD_NOT_FOUND',
    run: () =>
      facade.getAccountHistory(userId, input.accountId, readPageQuery(input)),
  });
  return historyPageView({
    entityKey: 'accountId',
    entityId: input.accountId,
    page,
  });
}

export async function executeCardGet({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { cardId } = CARD_TARGET_INPUT.parse(args);
  const card = await withDomainNotFound({
    code: 'ACCOUNT_OR_CARD_NOT_FOUND',
    run: () => facade.getCard(userId, cardId),
  });
  return cardDetailView(card);
}

export async function executeCardHistory({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = CARD_HISTORY_INPUT.parse(args);
  const page = await withDomainNotFound({
    code: 'ACCOUNT_OR_CARD_NOT_FOUND',
    run: () =>
      facade.getCardHistory(userId, input.cardId, readPageQuery(input)),
  });
  return historyPageView({
    entityKey: 'cardId',
    entityId: input.cardId,
    page,
  });
}

export async function executeCurrencyList({
  facade,
}: {
  facade: FinanceFacade;
}): Promise<JsonObject> {
  const currencies = await facade.listCurrencies();
  return { currencies };
}

function accountDetailView(account: AccountDetailRow): JsonObject {
  return {
    accountId: account.id,
    name: account.name,
    type: account.type,
    currency: account.currency,
    balance: moneyText(account.balance),
    earmarkedAmount: moneyText(account.earmarkedAmount),
    freeBalance: moneyText(account.freeBalance),
    institutionId: account.institutionId,
    institutionName: account.institutionName,
    accountNumberLast4: account.accountNumberLast4,
    isDefaultForInstitution: account.isDefaultForInstitution,
    isActive: account.isActive,
    createdAt: dateTimeText(account.createdAt),
    updatedAt: dateTimeText(account.updatedAt),
  };
}

function cardDetailView(card: CardDetailRow): JsonObject {
  return {
    cardId: card.id,
    name: card.name,
    type: card.type,
    network: card.network,
    lastFour: card.lastFour,
    institutionId: card.institutionId,
    institutionName: card.institutionName,
    accountId: card.accountId,
    accountName: card.accountName,
    statementClosingDay: card.statementClosingDay,
    paymentDueDay: card.paymentDueDay,
    nextStatementDate: dayText(card.nextStatementDate),
    nextPaymentDueDate: dayText(card.nextPaymentDueDate),
    isActive: card.isActive,
    balances: card.balances.map((balance) => ({
      currency: balance.currency,
      balance: moneyText(balance.balance),
      creditLimit: nullableMoneyText(balance.creditLimit),
      availableCredit: nullableMoneyText(balance.availableCredit),
    })),
  };
}

function historyPageView({
  entityKey,
  entityId,
  page,
}: {
  entityKey: 'accountId' | 'cardId';
  entityId: string;
  page: InstrumentHistoryPage;
}): JsonObject {
  return {
    [entityKey]: entityId,
    items: page.items.map(historyItemView),
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  };
}

function historyItemView(item: InstrumentHistoryItem): JsonObject {
  return {
    historyId: item.id,
    kind: item.kind,
    at: item.at,
    amount: item.amount === null ? null : moneyText(item.amount),
    currency: item.currency,
    payload: toJsonObject(item.payload),
  };
}

/** El payload de un evento es JSON guardado; se copia para no exponer referencias. */
function toJsonObject(payload: Record<string, unknown>): JsonObject {
  return JSON.parse(JSON.stringify(payload)) as JsonObject;
}
