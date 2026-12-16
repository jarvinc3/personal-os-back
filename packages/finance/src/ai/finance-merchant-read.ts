import {
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { financeActionInput } from './finance-action-input';
import { requireOwnedMerchant, withDomainNotFound } from './finance-ai-targets';
import { asObject, dateTimeText, moneyText } from './finance-ai-views';

const DEFAULT_PAGE = 20;
const MAX_PAGE = 50;

const LIST_INPUT = z
  .object({
    search: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .describe('Texto del nombre del comercio.')
      .optional(),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE)
      .describe('Comercios que quieres ver como máximo.')
      .optional(),
  })
  .strict();

const MERCHANT_PROPERTIES: Record<string, JsonObject> = {
  merchantId: { type: 'string' },
  name: { type: 'string' },
  categoryId: { type: ['string', 'null'] },
  aliases: { type: 'array', items: { type: 'string' } },
  monthSpend: { type: 'string' },
  monthMovements: { type: 'number' },
  possibleDuplicates: { type: 'number' },
};

const MERCHANT_DETAIL_PROPERTIES: Record<string, JsonObject> = {
  merchantId: { type: 'string' },
  name: { type: 'string' },
  normalizedKey: { type: 'string' },
  aliases: { type: 'array', items: { type: 'string' } },
  categoryId: { type: ['string', 'null'] },
  categorySource: { type: ['string', 'null'] },
  domain: { type: ['string', 'null'] },
  createdAt: { type: ['string', 'null'] },
  monthSpend: { type: 'string' },
  monthMovements: { type: 'number' },
};

const MERCHANT_SUGGESTION_PROPERTIES: Record<string, JsonObject> = {
  merchantId: { type: 'string' },
  name: { type: 'string' },
  categoryId: { type: ['string', 'null'] },
  categorySource: { type: ['string', 'null'] },
};

const MERCHANT_DUPLICATE_PROPERTIES: Record<string, JsonObject> = {
  merchantId: { type: 'string' },
  name: { type: 'string' },
  monthSpend: { type: 'string' },
  monthMovements: { type: 'number' },
  reason: { type: 'string' },
};

const MERCHANT_TARGET_INPUT = z
  .object({
    merchantId: z
      .string()
      .uuid()
      .describe('Id de un comercio que devolvió finance_merchant_list.'),
  })
  .strict();

const MERCHANT_SUGGEST_INPUT = z
  .object({
    merchant: z
      .string()
      .max(160)
      .describe('Texto del comercio tal como lo escribió el usuario.')
      .optional(),
  })
  .strict();

export function merchantListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_merchant_list',
    moduleSlug: 'finance',
    title: 'Listar los comercios',
    version: 1,
    description:
      'Devuelve los comercios del usuario con su gasto del mes, sus otros nombres y cuántos duplicados posibles tiene. Úsala para responder en qué comercios gasta y para obtener el id antes de descartar un duplicado.',
    input: financeActionInput(LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        merchants: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...MERCHANT_PROPERTIES },
            required: Object.keys(MERCHANT_PROPERTIES),
            additionalProperties: false,
          },
        },
        hasMore: { type: 'boolean' },
      },
      required: ['merchants', 'hasMore'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.merchants)) {
        throw new Error('Finance merchant list output is invalid');
      }
      return output;
    },
  });
}

export function merchantGetDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_merchant_get',
    moduleSlug: 'finance',
    title: 'Ver el detalle de un comercio',
    version: 1,
    description:
      'Devuelve un comercio propio con su nombre normalizado, sus otros nombres, su categoría, dominio y gasto del mes. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(MERCHANT_TARGET_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...MERCHANT_DETAIL_PROPERTIES },
      required: Object.keys(MERCHANT_DETAIL_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.merchantId !== 'string' ||
        typeof output.name !== 'string'
      ) {
        throw new Error('Finance merchant detail output is invalid');
      }
      return output;
    },
  });
}

export function merchantSuggestDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_merchant_suggest',
    moduleSlug: 'finance',
    title: 'Sugerir un comercio conocido',
    version: 1,
    description:
      'Devuelve el comercio propio que mejor coincide con un nombre escrito, con su categoría y su origen, o null si ninguno coincide. Es una lectura útil para completar una categoría antes de registrar un gasto.',
    input: financeActionInput(MERCHANT_SUGGEST_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        suggestion: {
          type: ['object', 'null'],
          properties: { ...MERCHANT_SUGGESTION_PROPERTIES },
          required: Object.keys(MERCHANT_SUGGESTION_PROPERTIES),
          additionalProperties: false,
        },
      },
      required: ['suggestion'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !('suggestion' in output)) {
        throw new Error('Finance merchant suggest output is invalid');
      }
      return output;
    },
  });
}

export function merchantDuplicatesDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_merchant_duplicates',
    moduleSlug: 'finance',
    title: 'Ver los posibles duplicados de un comercio',
    version: 1,
    description:
      'Devuelve los otros comercios propios que parecen el mismo, con su gasto del mes y el motivo de la coincidencia. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(MERCHANT_TARGET_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        merchantId: { type: 'string' },
        duplicates: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...MERCHANT_DUPLICATE_PROPERTIES },
            required: Object.keys(MERCHANT_DUPLICATE_PROPERTIES),
            additionalProperties: false,
          },
        },
      },
      required: ['merchantId', 'duplicates'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.merchantId !== 'string' ||
        !Array.isArray(output.duplicates)
      ) {
        throw new Error('Finance merchant duplicates output is invalid');
      }
      return output;
    },
  });
}

export async function executeMerchantList({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = LIST_INPUT.parse(args);
  const page = await facade.listMerchantPage(userId, {
    limit: input.limit ?? DEFAULT_PAGE,
    ...(input.search ? { search: input.search } : {}),
  });
  return {
    merchants: page.items.map((row) => ({
      merchantId: row.id,
      name: row.name,
      categoryId: row.categoryId,
      aliases: row.aliases,
      monthSpend: moneyText(row.monthSpend),
      monthMovements: row.monthMovements,
      possibleDuplicates: row.possibleDuplicates,
    })),
    hasMore: page.hasMore,
  };
}

type MerchantDetailRow = Awaited<ReturnType<FinanceFacade['getMerchant']>>;
type MerchantSuggestionRow = Awaited<
  ReturnType<FinanceFacade['suggestMerchant']>
>;
type MerchantDuplicateRow = Awaited<
  ReturnType<FinanceFacade['listMerchantDuplicates']>
>[number];

export async function executeMerchantGet({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { merchantId } = MERCHANT_TARGET_INPUT.parse(args);
  const merchant = await requireOwnedMerchant({
    facade,
    userId,
    merchantId,
  });
  return merchantDetailView(merchant);
}

export async function executeMerchantSuggest({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { merchant } = MERCHANT_SUGGEST_INPUT.parse(args);
  const suggestion = await facade.suggestMerchant(userId, merchant);
  return { suggestion: merchantSuggestionView(suggestion) };
}

export async function executeMerchantDuplicates({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { merchantId } = MERCHANT_TARGET_INPUT.parse(args);
  const duplicates = await withDomainNotFound({
    code: 'MERCHANT_NOT_FOUND',
    run: () => facade.listMerchantDuplicates(userId, merchantId),
  });
  return {
    merchantId,
    duplicates: duplicates.map(merchantDuplicateView),
  };
}

function merchantDetailView(merchant: MerchantDetailRow): JsonObject {
  return {
    merchantId: merchant.id,
    name: merchant.name,
    normalizedKey: merchant.normalizedKey,
    aliases: [...merchant.aliases],
    categoryId: merchant.categoryId,
    categorySource: merchant.categorySource,
    domain: merchant.domain,
    createdAt: dateTimeText(merchant.createdAt),
    monthSpend: moneyText(merchant.monthSpend),
    monthMovements: merchant.monthMovements,
  };
}

function merchantSuggestionView(
  suggestion: MerchantSuggestionRow,
): JsonObject | null {
  if (!suggestion) {
    return null;
  }
  return {
    merchantId: suggestion.merchantId,
    name: suggestion.name,
    categoryId: suggestion.categoryId,
    categorySource: suggestion.categorySource,
  };
}

function merchantDuplicateView(duplicate: MerchantDuplicateRow): JsonObject {
  return {
    merchantId: duplicate.id,
    name: duplicate.name,
    monthSpend: moneyText(duplicate.monthSpend),
    monthMovements: duplicate.monthMovements,
    reason: duplicate.reason,
  };
}
