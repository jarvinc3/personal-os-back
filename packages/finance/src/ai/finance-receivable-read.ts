import {
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { financeActionInput } from './finance-action-input';
import { requireOwnedReceivable } from './finance-ai-targets';
import { asObject } from './finance-ai-views';
import {
  RECEIVABLE_PAYMENT_VIEW_PROPERTIES,
  RECEIVABLE_VIEW_PROPERTIES,
  receivablePaymentView,
  receivableView,
  validateReceivablePaymentView,
  validateReceivableView,
  viewSchema,
} from './finance-planning-views';

const DEFAULT_PAGE = 20;
const MAX_PAGE = 50;
const PAYMENTS_PAGE = 20;

const LIST_INPUT = z
  .object({
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE)
      .describe('Cobros que quieres ver como máximo.')
      .optional(),
  })
  .strict();

const GET_INPUT = z
  .object({
    receivableId: z
      .string()
      .uuid()
      .describe('Id de un cobro que devolvió finance_receivable_list.'),
  })
  .strict();

export function receivableListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_receivable_list',
    moduleSlug: 'finance',
    title: 'Listar los cobros',
    version: 1,
    description:
      'Devuelve los cobros del usuario con lo que le deben, lo cobrado, lo pendiente y el estado. Úsala para responder quién le debe y antes de registrar un pago.',
    input: financeActionInput(LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: viewSchema(RECEIVABLE_VIEW_PROPERTIES),
        },
        hasMore: { type: 'boolean' },
      },
      required: ['items', 'hasMore'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = value as Record<string, unknown> | null;
      if (!output || !Array.isArray(output.items)) {
        throw new Error('Finance receivable list output is invalid');
      }
      output.items.forEach(validateReceivableView);
      return output as JsonObject;
    },
  });
}

export function receivableGetDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_receivable_get',
    moduleSlug: 'finance',
    title: 'Ver un cobro y sus pagos',
    version: 1,
    description:
      'Devuelve un cobro propio con sus últimos pagos, cuánto queda pendiente y si tiene saldo a favor. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(GET_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        ...RECEIVABLE_VIEW_PROPERTIES,
        payments: {
          type: 'array',
          items: viewSchema(RECEIVABLE_PAYMENT_VIEW_PROPERTIES),
        },
      },
      required: [...Object.keys(RECEIVABLE_VIEW_PROPERTIES), 'payments'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.payments)) {
        throw new Error('Finance receivable detail output is invalid');
      }
      validateReceivableView(output);
      output.payments.forEach(validateReceivablePaymentView);
      return output;
    },
  });
}

export async function executeReceivableList({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { limit } = LIST_INPUT.parse(args);
  const pageSize = limit ?? DEFAULT_PAGE;
  const receivables = await facade.listReceivables(userId);
  return {
    items: receivables
      .slice(0, pageSize)
      .map((receivable) => receivableView(receivable)),
    hasMore: receivables.length > pageSize,
  };
}

export async function executeReceivableGet({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { receivableId } = GET_INPUT.parse(args);
  const receivable = await requireOwnedReceivable({
    facade,
    userId,
    receivableId,
  });
  const payments = await facade.listReceivablePayments(userId, receivableId, {
    limit: PAYMENTS_PAGE,
  });
  return {
    ...receivableView(receivable),
    payments: payments.items.map((payment) => receivablePaymentView(payment)),
  };
}
