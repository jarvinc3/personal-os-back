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

/** Un patrimonio no se acota por filas: se acota por campos. */
const INCOMPLETE = 'INCOMPLETE';

const BALANCE_INPUT = z.object({}).strict();

const SLICE_PROPERTIES: Record<string, JsonObject> = {
  currency: { type: 'string' },
  assets: { type: 'string' },
  available: { type: 'string' },
  receivables: { type: 'string' },
  liabilities: { type: 'string' },
  netWorth: { type: 'string' },
};

const ISSUE_PROPERTIES: Record<string, JsonObject> = {
  code: { type: 'string' },
  currency: { type: 'string' },
  cardId: { type: ['string', 'null'] },
};

const NULLABLE_MONEY: JsonObject = { type: ['string', 'null'] };

export function balanceSheetDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_balance_sheet',
    moduleSlug: 'finance',
    title: 'Ver el patrimonio y el balance',
    version: 1,
    description:
      'Devuelve el patrimonio del usuario en su moneda base: cuentas, efectivo, cuentas por cobrar, deuda de tarjetas y préstamos, más el desglose por moneda y lo que falta para que el total sea completo. Cuando el estado es INCOMPLETE, di qué dato falta en vez de dar un total como definitivo. No trae las líneas de cada producto: para eso usa las lecturas del producto.',
    input: financeActionInput(BALANCE_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        asOf: { type: 'string' },
        rateDate: { type: 'string' },
        baseCurrency: { type: 'string' },
        status: { type: 'string' },
        netWorth: NULLABLE_MONEY,
        totalAssets: { type: 'string' },
        totalLiabilities: NULLABLE_MONEY,
        assets: {
          type: 'object',
          properties: {
            accounts: { type: 'string' },
            cash: { type: 'string' },
            receivables: { type: 'string' },
          },
          required: ['accounts', 'cash', 'receivables'],
          additionalProperties: false,
        },
        liabilities: {
          type: 'object',
          properties: {
            creditCards: NULLABLE_MONEY,
            loans: { type: 'string' },
          },
          required: ['creditCards', 'loans'],
          additionalProperties: false,
        },
        issues: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...ISSUE_PROPERTIES },
            required: Object.keys(ISSUE_PROPERTIES),
            additionalProperties: false,
          },
        },
        byCurrency: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...SLICE_PROPERTIES },
            required: Object.keys(SLICE_PROPERTIES),
            additionalProperties: false,
          },
        },
      },
      required: [
        'asOf',
        'rateDate',
        'baseCurrency',
        'status',
        'netWorth',
        'totalAssets',
        'totalLiabilities',
        'assets',
        'liabilities',
        'issues',
        'byCurrency',
      ],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.status !== 'string' ||
        typeof output.baseCurrency !== 'string'
      ) {
        throw new Error('Finance balance sheet output is invalid');
      }
      if (output.status === INCOMPLETE && !Array.isArray(output.issues)) {
        throw new Error('An incomplete balance sheet must say what is missing');
      }
      return output;
    },
  });
}

export async function executeBalanceSheet({
  facade,
  userId,
}: {
  facade: FinanceFacade;
  userId: string;
}): Promise<JsonObject> {
  const sheet = await facade.getBalanceSheet(userId);
  const global = sheet.global;
  return {
    asOf: sheet.asOf,
    rateDate: sheet.rateDate,
    baseCurrency: sheet.baseCurrency,
    // El total solo se presenta como definitivo cuando el estado es completo.
    status: global.status,
    netWorth: nullableMoney(global.netWorth),
    totalAssets: moneyText(global.totalAssets),
    totalLiabilities: nullableMoney(global.totalLiabilities),
    assets: {
      accounts: moneyText(global.assets.accounts),
      cash: moneyText(global.assets.cash),
      receivables: moneyText(global.assets.receivables),
    },
    liabilities: {
      creditCards: nullableMoney(global.liabilities.creditCards),
      loans: moneyText(global.liabilities.loans),
    },
    issues: global.issues.map((issue) => ({
      code: issue.code,
      currency: issue.currency,
      cardId: 'cardId' in issue ? issue.cardId : null,
    })),
    byCurrency: global.byCurrency.map((slice) => ({
      currency: slice.currency,
      assets: moneyText(slice.assets),
      available: moneyText(slice.available),
      receivables: moneyText(slice.receivables),
      liabilities: moneyText(slice.liabilities),
      netWorth: moneyText(slice.netWorth),
    })),
  };
}

function nullableMoney(value: string | null): string | null {
  return value === null ? null : moneyText(value);
}
