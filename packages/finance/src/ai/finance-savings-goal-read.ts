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
import {
  requireOwnedSavingsGoal,
  withDomainNotFound,
} from './finance-ai-targets';
import { asObject } from './finance-ai-views';
import {
  SAVINGS_GOAL_ALLOCATION_PROPERTIES,
  SAVINGS_GOAL_DETAIL_PROPERTIES,
  SAVINGS_GOAL_VIEW_PROPERTIES,
  accountNameMap,
  savingsGoalAllocationView,
  savingsGoalDetailView,
  savingsGoalView,
  validateSavingsGoalDetailView,
  validateSavingsGoalView,
  viewSchema,
} from './finance-planning-views';

const DEFAULT_PAGE = 20;
const MAX_PAGE = 50;

const LIST_INPUT = z
  .object({
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE)
      .describe('Metas que quieres ver como máximo.')
      .optional(),
  })
  .strict();

const GET_INPUT = z
  .object({
    savingsGoalId: z
      .string()
      .uuid()
      .describe('Id de una meta que devolvió finance_savings_goal_list.'),
  })
  .strict();

const ALLOCATIONS_INPUT = z
  .object({
    savingsGoalId: z
      .string()
      .uuid()
      .describe('Id de una meta que devolvió finance_savings_goal_list.'),
    limit: READ_LIMIT_INPUT,
    cursor: READ_CURSOR_INPUT,
  })
  .strict();

export function savingsGoalListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_savings_goal_list',
    moduleSlug: 'finance',
    title: 'Listar las metas de ahorro',
    version: 1,
    description:
      'Devuelve las metas de ahorro del usuario con su objetivo, lo apartado, lo que falta y su cuenta. Úsala para responder cuánto falta para una meta y antes de crearla, editarla o apartar dinero.',
    input: financeActionInput(LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: viewSchema(SAVINGS_GOAL_VIEW_PROPERTIES),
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
        throw new Error('Finance savings goal list output is invalid');
      }
      output.items.forEach(validateSavingsGoalView);
      return output as JsonObject;
    },
  });
}

export function savingsGoalGetDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_savings_goal_get',
    moduleSlug: 'finance',
    title: 'Ver el detalle de una meta de ahorro',
    version: 1,
    description:
      'Devuelve una meta de ahorro propia con su objetivo, lo apartado, lo que falta, su cuenta, su modo y si está completa. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(GET_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...SAVINGS_GOAL_DETAIL_PROPERTIES },
      required: Object.keys(SAVINGS_GOAL_DETAIL_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput: validateSavingsGoalDetailView,
  });
}

export function savingsGoalAllocationsDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_savings_goal_allocations',
    moduleSlug: 'finance',
    title: 'Ver las asignaciones de una meta de ahorro',
    version: 1,
    description:
      'Devuelve una página de las asignaciones de una meta propia, más recientes primero, con su importe, tipo y movimiento relacionado. Cubre también el alias deprecado de contribuciones. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(ALLOCATIONS_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        savingsGoalId: { type: 'string' },
        allocations: {
          type: 'array',
          items: viewSchema(SAVINGS_GOAL_ALLOCATION_PROPERTIES),
        },
        nextCursor: { type: ['string', 'null'] },
        hasMore: { type: 'boolean' },
      },
      required: ['savingsGoalId', 'allocations', 'nextCursor', 'hasMore'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.savingsGoalId !== 'string' ||
        !Array.isArray(output.allocations)
      ) {
        throw new Error('Finance savings goal allocations output is invalid');
      }
      return output;
    },
  });
}

export async function executeSavingsGoalList({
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
  const [goals, accounts] = await Promise.all([
    facade.listSavingsGoals(userId),
    facade.listAccounts(userId),
  ]);
  const visible = goals.slice(0, pageSize);
  const accountNames = accountNameMap(accounts);
  return {
    items: visible.map((goal) =>
      savingsGoalView({
        goal,
        accountName: goal.accountId
          ? (accountNames.get(goal.accountId) ?? null)
          : null,
      }),
    ),
    hasMore: goals.length > pageSize,
  };
}

export async function executeSavingsGoalGet({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { savingsGoalId } = GET_INPUT.parse(args);
  const goal = await requireOwnedSavingsGoal({
    facade,
    userId,
    savingsGoalId,
  });
  const accounts = goal.accountId ? await facade.listAccounts(userId) : [];
  const accountNames = accountNameMap(accounts);
  return savingsGoalDetailView({
    goal,
    accountName: goal.accountId
      ? (accountNames.get(goal.accountId) ?? null)
      : null,
  });
}

export async function executeSavingsGoalAllocations({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = ALLOCATIONS_INPUT.parse(args);
  const page = await withDomainNotFound({
    code: 'SAVINGS_GOAL_NOT_FOUND',
    run: () =>
      facade.listSavingsGoalContributions(
        userId,
        input.savingsGoalId,
        readPageQuery(input),
      ),
  });
  return {
    savingsGoalId: input.savingsGoalId,
    allocations: page.items.map(savingsGoalAllocationView),
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  };
}
