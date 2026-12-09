import {
  AiCapabilityError,
  defineAiAction,
  type AiActionHandler,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { normalizeCurrencyCode } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import { asObject, moneyText } from './finance-ai-views';

const CURRENCY_PATTERN = /^[A-Za-z]{3}$/;
const MAX_QUOTES = 20;

const BASE_CURRENCY_INPUT = z
  .object({
    baseCurrency: z
      .string()
      .regex(CURRENCY_PATTERN)
      .describe('Moneda base nueva, ISO 4217, por ejemplo USD.'),
  })
  .strict();

const EXCHANGE_RATE_INPUT = z
  .object({
    quotes: z
      .array(z.string().regex(CURRENCY_PATTERN))
      .min(1)
      .max(MAX_QUOTES)
      .describe('Monedas a cotizar, por ejemplo ["USD","EUR"].'),
    base: z
      .string()
      .regex(CURRENCY_PATTERN)
      .describe('Moneda base de la cotización; si se omite, la del usuario.')
      .optional(),
  })
  .strict();

const BASE_CURRENCY_RESULT_PROPERTIES: Record<string, JsonObject> = {
  baseCurrency: { type: 'string' },
  previousBaseCurrency: { type: 'string' },
  rebasedTransactions: { type: 'number' },
  rebasedBudgets: { type: 'number' },
};

const RATE_PROPERTIES: Record<string, JsonObject> = {
  currency: { type: 'string' },
  rate: { type: ['string', 'null'] },
};

export function baseCurrencyUpdateDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_base_currency_update',
    moduleSlug: 'finance',
    title: 'Cambiar la moneda base',
    version: 1,
    description:
      'Elige la moneda en la que Finanzas suma todo y reconvierte los montos base guardados. Mueve todos los totales del módulo, así que siempre pide confirmación y se deshace volviendo a la moneda anterior.',
    input: financeActionInput(BASE_CURRENCY_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...BASE_CURRENCY_RESULT_PROPERTIES },
      required: Object.keys(BASE_CURRENCY_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler,
    undo,
    undoCheck,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.baseCurrency !== 'string' ||
        typeof output.previousBaseCurrency !== 'string'
      ) {
        throw new Error('Finance base currency output is invalid');
      }
      return output;
    },
  });
}

export function exchangeRateListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_exchange_rate_list',
    moduleSlug: 'finance',
    title: 'Ver los tipos de cambio',
    version: 1,
    description:
      'Devuelve la tasa de mercado de hasta 20 monedas contra una base, con la fecha de la cotización. Úsala para explicar cuánto vale un importe en otra moneda. Una moneda sin cotización devuelve la tasa en null, no un cero.',
    input: financeActionInput(EXCHANGE_RATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        baseCurrency: { type: 'string' },
        date: { type: 'string' },
        rates: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...RATE_PROPERTIES },
            required: Object.keys(RATE_PROPERTIES),
            additionalProperties: false,
          },
        },
      },
      required: ['baseCurrency', 'date', 'rates'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.baseCurrency !== 'string' ||
        !Array.isArray(output.rates)
      ) {
        throw new Error('Finance exchange rates output is invalid');
      }
      return output;
    },
  });
}

export async function executeBaseCurrencyUpdate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = BASE_CURRENCY_INPUT.parse(args);
  // La forma la valida el esquema; que exista una tasa lo decide el dominio.
  const changed = await facade.changeBaseCurrency(
    userId,
    normalizeCurrencyCode(input.baseCurrency),
  );
  return {
    baseCurrency: changed.baseCurrency,
    previousBaseCurrency: changed.previousBaseCurrency,
    rebasedTransactions: changed.rebasedTransactions,
    rebasedBudgets: changed.rebasedBudgets,
  };
}

export async function executeExchangeRateList({
  facade,
  userId,
  now,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  now: Date;
  args: unknown;
}): Promise<JsonObject> {
  const input = EXCHANGE_RATE_INPUT.parse(args);
  const base = input.base
    ? normalizeCurrencyCode(input.base)
    : await facade.getBaseCurrency(userId);
  const quotes = input.quotes.map((quote) => normalizeCurrencyCode(quote));
  const rates = await facade.getExchangeRates(base, quotes, now);
  return {
    baseCurrency: rates.baseCurrency,
    date: rates.date,
    rates: rates.rates.map((quote) => ({
      currency: quote.currency,
      rate: quote.rate === null ? null : moneyText(quote.rate),
    })),
  };
}

function storedBaseCurrency({ payload, appliedResult }: AiActionUndoInput): {
  baseCurrency: string;
  previous: string;
} {
  const applied = asObject(appliedResult) ?? {};
  const baseCurrency = applied.baseCurrency;
  const previous = applied.previousBaseCurrency;
  if (typeof baseCurrency !== 'string' || typeof previous !== 'string') {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no base currency',
      { baseCurrency: payload.baseCurrency },
    );
  }
  return { baseCurrency, previous };
}

/** Deshacer solo procede si la moneda base sigue como la dejó la acción. */
export function baseCurrencyUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedBaseCurrency(input);
    const current = await facade.getBaseCurrency(ctx.userId);
    return current === stored.baseCurrency ? null : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa: vuelve a la moneda anterior y reconvierte otra vez. */
export function baseCurrencyUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedBaseCurrency(input);
    const changed = await facade.changeBaseCurrency(
      ctx.userId,
      stored.previous,
    );
    return {
      baseCurrency: changed.baseCurrency,
      rebasedTransactions: changed.rebasedTransactions,
      rebasedBudgets: changed.rebasedBudgets,
    };
  };
}
