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
