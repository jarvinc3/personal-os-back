import {
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { financeActionInput } from './finance-action-input';
import { requireOwnedCard, withDomainNotFound } from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';

/** Un semestre de estados basta para comparar; doce es el tope de un año. */
const DEFAULT_STATEMENTS = 6;
const MAX_STATEMENTS = 12;
/** Un ciclo de facturación cabe en estas filas; el total viaja aparte. */
const MAX_MOVEMENTS = 20;
const MAX_PAYMENTS = 10;

const LIST_INPUT = z
  .object({
    cardId: z
      .string()
      .uuid()
      .describe('Tarjeta de crédito, de finance_card_list.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_STATEMENTS)
      .describe(
        `Estados que quieres ver como máximo. ${DEFAULT_STATEMENTS} por defecto.`,
      )
      .optional(),
  })
  .strict();

const GET_INPUT = z
  .object({
    cardId: z
      .string()
      .uuid()
      .describe('Tarjeta de crédito, de finance_card_list.'),
    statementId: z
      .string()
      .describe('Estado de cuenta, de finance_card_statement_list.'),
  })
  .strict();

const STATEMENT_PROPERTIES: Record<string, JsonObject> = {
  statementId: { type: 'string' },
  currency: { type: 'string' },
  cycleStart: { type: 'string' },
  cycleEnd: { type: 'string' },
  dueDate: { type: ['string', 'null'] },
  closingBalance: { type: 'string' },
  minimumPayment: { type: 'string' },
  paidAmount: { type: 'string' },
  remaining: { type: 'string' },
  status: { type: 'string' },
};

const MOVEMENT_PROPERTIES: Record<string, JsonObject> = {
  date: { type: 'string' },
  description: { type: ['string', 'null'] },
  merchant: { type: ['string', 'null'] },
  amount: { type: 'string' },
  currency: { type: 'string' },
  type: { type: 'string' },
  status: { type: 'string' },
};

const PAYMENT_PROPERTIES: Record<string, JsonObject> = {
  date: { type: 'string' },
  amount: { type: 'string' },
  currency: { type: 'string' },
  status: { type: 'string' },
};

export function cardStatementListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_card_statement_list',
    moduleSlug: 'finance',
    title: 'Ver los estados de cuenta de una tarjeta',
    version: 1,
    description:
      'Devuelve los estados de facturación de una tarjeta de crédito con su cierre, vencimiento, saldo y pago mínimo. Seis por lectura y doce como máximo. Úsala para responder cuánto llegó o cuándo vence.',
    input: financeActionInput(LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        cardId: { type: 'string' },
        statements: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...STATEMENT_PROPERTIES },
            required: Object.keys(STATEMENT_PROPERTIES),
            additionalProperties: false,
          },
        },
        hasMore: { type: 'boolean' },
      },
      required: ['cardId', 'statements', 'hasMore'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.cardId !== 'string' ||
        !Array.isArray(output.statements)
      ) {
        throw new Error('Finance card statement list output is invalid');
      }
      return output;
    },
  });
}

export function cardStatementGetDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_card_statement_get',
    moduleSlug: 'finance',
    title: 'Ver un estado de cuenta',
    version: 1,
    description:
      'Devuelve un estado de cuenta con sus movimientos y los pagos posteriores al cierre. Veinte movimientos y diez pagos por lectura; el total de cada lista viaja aparte. Úsala para explicar en qué se fue el saldo del estado.',
    input: financeActionInput(GET_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        cardId: { type: 'string' },
        statement: {
          type: 'object',
          properties: { ...STATEMENT_PROPERTIES },
          required: Object.keys(STATEMENT_PROPERTIES),
          additionalProperties: false,
        },
        movements: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...MOVEMENT_PROPERTIES },
            required: Object.keys(MOVEMENT_PROPERTIES),
            additionalProperties: false,
          },
        },
        movementCount: { type: 'number' },
        payments: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...PAYMENT_PROPERTIES },
            required: Object.keys(PAYMENT_PROPERTIES),
            additionalProperties: false,
          },
        },
        paymentCount: { type: 'number' },
      },
      required: [
        'cardId',
        'statement',
        'movements',
        'movementCount',
        'payments',
        'paymentCount',
      ],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      const statement = asObject(output?.statement);
      if (
        !output ||
        !statement ||
        typeof statement.statementId !== 'string' ||
        !Array.isArray(output.movements)
      ) {
        throw new Error('Finance card statement output is invalid');
      }
      return output;
    },
  });
}

export async function executeCardStatementList({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = LIST_INPUT.parse(args);
  await requireOwnedCard({ facade, userId, cardId: input.cardId });
  const page = await facade.listCardStatementPage(
    userId,
    input.cardId,
    input.limit ?? DEFAULT_STATEMENTS,
  );
  return {
    cardId: input.cardId,
    statements: page.items.map(statementView),
    hasMore: page.hasMore,
  };
}

export async function executeCardStatementGet({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = GET_INPUT.parse(args);
  await requireOwnedCard({ facade, userId, cardId: input.cardId });
  const detail = await withDomainNotFound({
    code: 'CARD_STATEMENT_NOT_FOUND',
    run: () => facade.getCardStatement(userId, input.cardId, input.statementId),
  });
  return {
    cardId: input.cardId,
    statement: statementView(detail.statement),
    movements: detail.movements.slice(0, MAX_MOVEMENTS).map((movement) => ({
      date: isoDay(movement.transactionDate),
      description: movement.description,
      merchant: movement.merchant,
      amount: moneyText(movement.amount),
      currency: movement.currency,
      type: movement.type,
      status: movement.status,
    })),
    movementCount: detail.movements.length,
    payments: detail.payments.slice(0, MAX_PAYMENTS).map((payment) => ({
      date: isoDay(payment.transactionDate),
      amount: moneyText(payment.amount),
      currency: payment.currency,
      status: payment.status,
    })),
    paymentCount: detail.payments.length,
  };
}

export type StatementRow = Awaited<
  ReturnType<FinanceFacade['listCardStatementPage']>
>['items'][number];

export function statementView(statement: StatementRow): JsonObject {
  return {
    statementId: statement.id,
    currency: statement.currency,
    cycleStart: isoDay(statement.cycleStart),
    cycleEnd: isoDay(statement.cycleEnd),
    dueDate: statement.dueDate === null ? null : isoDay(statement.dueDate),
    closingBalance: moneyText(statement.closingBalance),
    minimumPayment: moneyText(statement.minimumPayment),
    paidAmount: moneyText(statement.paidAmount),
    remaining: moneyText(statement.remaining),
    status: statement.status,
  };
}

export function isoDay(value: Date | string): string {
  return typeof value === 'string'
    ? value.slice(0, 10)
    : value.toISOString().slice(0, 10);
}
