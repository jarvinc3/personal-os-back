import {
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { financeActionInput } from './finance-action-input';
import { asObject, moneyText } from './finance-ai-views';

const ACCOUNT_LIST_INPUT = z
  .object({
    includeInactive: z
      .boolean()
      .describe('Incluye cuentas desactivadas. Por defecto solo las activas.')
      .optional(),
  })
  .strict();

const CARD_LIST_INPUT = ACCOUNT_LIST_INPUT;

const CATEGORY_LIST_INPUT = z
  .object({
    type: z
      .enum(['EXPENSE', 'INCOME'])
      .describe('EXPENSE para gastos, INCOME para ingresos.')
      .optional(),
  })
  .strict();

const DEFAULT_PAGE = 20;
const MAX_PAGE = 50;

const INSTITUTION_LIST_INPUT = z
  .object({
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE)
      .describe('Instituciones que quieres ver como máximo.')
      .optional(),
  })
  .strict();

const ACCOUNT_PROPERTIES: Record<string, JsonObject> = {
  accountId: { type: 'string' },
  name: { type: 'string' },
  institutionName: { type: ['string', 'null'] },
  type: { type: 'string' },
  currency: { type: 'string' },
  balance: { type: 'string' },
  freeBalance: { type: 'string' },
  isActive: { type: 'boolean' },
};

const CARD_BALANCE_PROPERTIES: Record<string, JsonObject> = {
  currency: { type: 'string' },
  balance: { type: 'string' },
  creditLimit: { type: ['string', 'null'] },
  availableCredit: { type: ['string', 'null'] },
};

const CARD_PROPERTIES: Record<string, JsonObject> = {
  cardId: { type: 'string' },
  name: { type: 'string' },
  institutionName: { type: ['string', 'null'] },
  type: { type: 'string' },
  network: { type: ['string', 'null'] },
  lastFour: { type: ['string', 'null'] },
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

const CATEGORY_PROPERTIES: Record<string, JsonObject> = {
  categoryId: { type: 'string' },
  name: { type: 'string' },
  type: { type: 'string' },
  parentId: { type: ['string', 'null'] },
  isSystem: { type: 'boolean' },
};

const INSTITUTION_PROPERTIES: Record<string, JsonObject> = {
  institutionId: { type: 'string' },
  name: { type: 'string' },
  type: { type: 'string' },
  shortName: { type: ['string', 'null'] },
  country: { type: ['string', 'null'] },
  isActive: { type: 'boolean' },
  isSystem: { type: 'boolean' },
};

export function accountListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_account_list',
    moduleSlug: 'finance',
    title: 'Listar cuentas',
    version: 1,
    description:
      'Devuelve las cuentas propias con su id, nombre, institución, moneda y saldo actual. Úsala para elegir la cuenta de un gasto, una transferencia o un pago antes de proponerlo.',
    input: financeActionInput(ACCOUNT_LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        accounts: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...ACCOUNT_PROPERTIES },
            required: Object.keys(ACCOUNT_PROPERTIES),
            additionalProperties: false,
          },
        },
      },
      required: ['accounts'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.accounts)) {
        throw new Error('Finance account list output is invalid');
      }
      return output;
    },
  });
}

export function cardListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_card_list',
    moduleSlug: 'finance',
    title: 'Listar tarjetas',
    version: 1,
    description:
      'Devuelve las tarjetas propias con su id, nombre, institución, red, últimos cuatro y saldo por moneda con el crédito disponible. Úsala para elegir la tarjeta de un gasto o el destino de un pago.',
    input: financeActionInput(CARD_LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        cards: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...CARD_PROPERTIES },
            required: Object.keys(CARD_PROPERTIES),
            additionalProperties: false,
          },
        },
      },
      required: ['cards'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.cards)) {
        throw new Error('Finance card list output is invalid');
      }
      return output;
    },
  });
}

export function categoryListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_category_list',
    moduleSlug: 'finance',
    title: 'Listar categorías',
    version: 1,
    description:
      'Devuelve las categorías visibles del usuario —propias y del sistema— con su id, nombre, tipo y categoría padre. Úsala para elegir la categoría de un gasto o ingreso, o para saber con qué nombre llamarla.',
    input: financeActionInput(CATEGORY_LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        categories: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...CATEGORY_PROPERTIES },
            required: Object.keys(CATEGORY_PROPERTIES),
            additionalProperties: false,
          },
        },
      },
      required: ['categories'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.categories)) {
        throw new Error('Finance category list output is invalid');
      }
      return output;
    },
  });
}

export async function executeAccountList({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { includeInactive = false } = ACCOUNT_LIST_INPUT.parse(args);
  const accounts = await facade.listAccounts(userId);
  return {
    accounts: accounts
      .filter((account) => includeInactive || account.isActive)
      .map((account) => ({
        accountId: account.id,
        name: account.name,
        institutionName: account.institutionName,
        type: account.type,
        currency: account.currency,
        balance: moneyText(account.balance),
        freeBalance: moneyText(account.freeBalance),
        isActive: account.isActive,
      })),
  };
}

export async function executeCardList({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { includeInactive = false } = CARD_LIST_INPUT.parse(args);
  const cards = await facade.listCards(userId);
  return {
    cards: cards
      .filter((card) => includeInactive || card.isActive)
      .map((card) => ({
        cardId: card.id,
        name: card.name,
        institutionName: card.institutionName,
        type: card.type,
        network: card.network,
        lastFour: card.lastFour,
        isActive: card.isActive,
        balances: card.balances.map((balance) => ({
          currency: balance.currency,
          balance: moneyText(balance.balance),
          creditLimit: balance.creditLimit,
          availableCredit: balance.availableCredit,
        })),
      })),
  };
}

export async function executeCategoryList({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { type } = CATEGORY_LIST_INPUT.parse(args);
  const categories = await facade.listCategories(userId, type);
  return {
    categories: categories.map((category) => ({
      categoryId: category.id,
      name: category.name,
      type: category.type,
      parentId: category.parentId,
      isSystem: category.isSystem,
    })),
  };
}

export function institutionListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_institution_list',
    moduleSlug: 'finance',
    title: 'Listar las instituciones y sus productos',
    version: 1,
    description:
      'Devuelve los bancos y emisores del usuario con su id, nombre, tipo y país. Cada producto ya viene con el nombre de su institución: cruza esta lista con finance_account_list y finance_card_list para responder qué tiene en cada banco.',
    input: financeActionInput(INSTITUTION_LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        institutions: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...INSTITUTION_PROPERTIES },
            required: Object.keys(INSTITUTION_PROPERTIES),
            additionalProperties: false,
          },
        },
        hasMore: { type: 'boolean' },
      },
      required: ['institutions', 'hasMore'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.institutions)) {
        throw new Error('Finance institution list output is invalid');
      }
      return output;
    },
  });
}

export async function executeInstitutionList({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { limit } = INSTITUTION_LIST_INPUT.parse(args);
  const page = await facade.listInstitutions(userId, limit ?? DEFAULT_PAGE);
  return {
    institutions: page.items.map((institution) => ({
      institutionId: institution.id,
      name: institution.name,
      type: institution.type,
      shortName: institution.shortName,
      country: institution.country,
      isActive: institution.isActive,
      isSystem: institution.isSystem,
    })),
    hasMore: page.hasMore,
  };
}
