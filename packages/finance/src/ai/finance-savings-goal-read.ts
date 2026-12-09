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
  SAVINGS_GOAL_VIEW_PROPERTIES,
  accountNameMap,
  savingsGoalView,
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
