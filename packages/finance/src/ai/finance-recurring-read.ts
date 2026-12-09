import {
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import type { ListRecurringQueryDto } from '../recurring/presentation/dto/list-recurring-query.dto';
import { financeActionInput } from './finance-action-input';
import { asObject, moneyText } from './finance-ai-views';

const DEFAULT_PAGE = 20;
const MAX_PAGE = 50;
const RECURRING_STATUSES = ['SUGGESTED', 'CONFIRMED', 'DISMISSED'] as const;

const LIST_INPUT = z
  .object({
    status: z
      .enum(RECURRING_STATUSES)
      .describe('SUGGESTED, CONFIRMED o DISMISSED.')
      .optional(),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE)
      .describe('Patrones que quieres ver como máximo.')
      .optional(),
  })
  .strict();

const PATTERN_PROPERTIES: Record<string, JsonObject> = {
  patternId: { type: 'string' },
  merchantId: { type: ['string', 'null'] },
  merchantName: { type: 'string' },
  categoryId: { type: ['string', 'null'] },
  avgAmount: { type: 'string' },
  currency: { type: 'string' },
  frequency: { type: 'number' },
  nextExpectedDate: { type: 'string' },
  status: { type: 'string' },
  kind: { type: 'string' },
  monthlyEquivalent: { type: 'string' },
  annualEquivalent: { type: 'string' },
  daysUntil: { type: 'number' },
};

export function recurringListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_recurring_list',
    moduleSlug: 'finance',
    title: 'Listar los pagos recurrentes',
    version: 1,
    description:
      'Devuelve los patrones de pago que el sistema detectó en los movimientos, con su importe medio, cada cuánto se repiten y la próxima fecha esperada. Un patrón sugerido es una propuesta que el usuario aún no confirmó: dilo así.',
    input: financeActionInput(LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        patterns: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...PATTERN_PROPERTIES },
            required: Object.keys(PATTERN_PROPERTIES),
            additionalProperties: false,
          },
        },
        hasMore: { type: 'boolean' },
      },
      required: ['patterns', 'hasMore'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.patterns)) {
        throw new Error('Finance recurring list output is invalid');
      }
      return output;
    },
  });
}

export async function executeRecurringList({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = LIST_INPUT.parse(args);
  const query: ListRecurringQueryDto = {
    limit: input.limit ?? DEFAULT_PAGE,
    ...(input.status ? { status: input.status } : {}),
  };
  const page = await facade.listRecurringPatterns(userId, query);
  return {
    patterns: page.items.map((pattern) => ({
      patternId: pattern.id,
      merchantId: pattern.merchantId,
      merchantName: pattern.merchantName,
      categoryId: pattern.categoryId,
      avgAmount: moneyText(pattern.avgAmount),
      currency: pattern.currency,
      frequency: pattern.frequency,
      nextExpectedDate: pattern.nextExpectedDate,
      status: pattern.status,
      kind: pattern.kind,
      monthlyEquivalent: moneyText(pattern.monthlyEquivalent),
      annualEquivalent: moneyText(pattern.annualEquivalent),
      daysUntil: pattern.daysUntil,
    })),
    hasMore: page.hasMore,
  };
}
