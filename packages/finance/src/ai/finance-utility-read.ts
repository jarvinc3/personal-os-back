import {
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
  type JsonValue,
} from '@personal-os/contracts';
import { z } from 'zod';
import {
  FINANCE_ENTITY_TYPES,
  MAX_ENTITY_REFS,
  type FinanceEntityType,
} from '../entities/domain/entity-reference';
import type { FinanceEntityLookupService } from '../entities/application/finance-entity-lookup.service';
import type { FinanceFacade } from '../finance.facade';
import { financeActionInput } from './finance-action-input';
import { asObject } from './finance-ai-views';

const ENTITY_LOOKUP_INPUT = z
  .object({
    refs: z
      .array(
        z
          .object({
            type: z
              .enum(
                FINANCE_ENTITY_TYPES as [
                  FinanceEntityType,
                  ...FinanceEntityType[],
                ],
              )
              .describe(
                'Tipo de producto: transaction, account, card, loan, budget, savingsGoal, receivable, subscription, merchant, category o institution.',
              ),
            id: z
              .string()
              .uuid()
              .describe('Id del producto que quieres resolver.'),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_ENTITY_REFS)
      .describe(`Referencias a resolver; como máximo ${MAX_ENTITY_REFS}.`),
  })
  .strict();

const QUICK_ENTRY_INPUT = z
  .object({
    text: z
      .string()
      .min(2)
      .max(280)
      .describe('Frase corta escrita por el usuario, entre 2 y 280 letras.'),
  })
  .strict();

const QUICK_ENTRY_DRAFT_PROPERTIES: Record<string, JsonObject> = {
  type: { type: 'string' },
  amount: { type: 'string' },
  currency: { type: 'string' },
  categoryId: { type: ['string', 'null'] },
  accountId: { type: ['string', 'null'] },
  cardId: { type: ['string', 'null'] },
  date: { type: 'string' },
  merchant: { type: ['string', 'null'] },
  description: { type: ['string', 'null'] },
};

export function entityLookupDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_entity_lookup',
    moduleSlug: 'finance',
    title: 'Resolver entidades de Finanzas',
    version: 1,
    description:
      'Resuelve en lote referencias del usuario a cuentas, tarjetas, movimientos, presupuestos, préstamos, metas, cobros, suscripciones, comercios, categorías o instituciones. Devuelve la misma representación que su ruta REST en el mismo orden; una referencia ajena o inexistente viene como null. Es una lectura: no registra actividad.',
    input: financeActionInput(ENTITY_LOOKUP_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: { type: ['object', 'null'] },
        },
      },
      required: ['items'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.items)) {
        throw new Error('Finance entity lookup output is invalid');
      }
      return output;
    },
  });
}

export function quickEntryParseDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_quick_entry_parse',
    moduleSlug: 'finance',
    title: 'Interpretar una entrada rápida',
    version: 1,
    description:
      'Convierte una frase como «gasté 500 en el súper ayer» en un borrador de movimiento con su tipo, importe, cuenta, tarjeta, categoría y fecha. No guarda nada ni crea un movimiento: si el usuario quiere registrarlo, usa finance_transaction_create con su confirmación habitual.',
    input: financeActionInput(QUICK_ENTRY_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        draft: {
          type: 'object',
          properties: { ...QUICK_ENTRY_DRAFT_PROPERTIES },
          required: Object.keys(QUICK_ENTRY_DRAFT_PROPERTIES),
          additionalProperties: false,
        },
        confidence: { type: 'number' },
        missing: { type: 'array', items: { type: 'string' } },
      },
      required: ['draft', 'confidence', 'missing'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      const draft = asObject(output?.draft);
      if (
        !output ||
        !draft ||
        typeof draft.type !== 'string' ||
        typeof draft.amount !== 'string' ||
        typeof output.confidence !== 'number' ||
        !Array.isArray(output.missing)
      ) {
        throw new Error('Finance quick entry parse output is invalid');
      }
      return output;
    },
  });
}

export async function executeEntityLookup({
  entities,
  userId,
  args,
}: {
  entities: Pick<FinanceEntityLookupService, 'lookup'>;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { refs } = ENTITY_LOOKUP_INPUT.parse(args);
  const resolved = await entities.lookup(userId, refs);
  return {
    items: resolved.map((item) => toPublicJson(item)),
  };
}

type QuickEntryParseRow = Awaited<ReturnType<FinanceFacade['parseQuickEntry']>>;

export async function executeQuickEntryParse({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { text } = QUICK_ENTRY_INPUT.parse(args);
  const parsed = await facade.parseQuickEntry(userId, text);
  return quickEntryParseView(parsed);
}

function quickEntryParseView(parsed: QuickEntryParseRow): JsonObject {
  return {
    draft: {
      type: parsed.draft.type,
      amount: parsed.draft.amount,
      currency: parsed.draft.currency,
      categoryId: parsed.draft.categoryId,
      accountId: parsed.draft.accountId,
      cardId: parsed.draft.cardId,
      date: parsed.draft.date,
      merchant: parsed.draft.merchant,
      description: parsed.draft.description,
    },
    confidence: parsed.confidence,
    missing: [...parsed.missing],
  };
}

/**
 * Las entidades ya vienen con la forma pública de su ruta; el viaje por JSON
 * convierte fechas y decimales igual que la respuesta HTTP y las copia.
 */
function toPublicJson(entity: unknown): JsonValue {
  return JSON.parse(JSON.stringify(entity)) as JsonValue;
}
