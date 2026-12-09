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
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
import { requireOwnedCategory } from './finance-ai-targets';
import { asObject } from './finance-ai-views';

const NAME_MAX_CHARS = 80;
const ICON_MAX_CHARS = 40;
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

const CREATE_INPUT = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(NAME_MAX_CHARS)
      .describe(
        'Nombre de la categoría, en español y sin repetir una que ya exista.',
      ),
    type: z
      .enum(['EXPENSE', 'INCOME'])
      .describe(
        'EXPENSE para gastos, INCOME para ingresos. Por defecto EXPENSE.',
      )
      .optional(),
    parentId: z
      .string()
      .uuid()
      .describe('Categoría padre, de finance_category_list, del mismo tipo.')
      .optional(),
    icon: z.string().trim().min(1).max(ICON_MAX_CHARS).optional(),
    color: z
      .string()
      .regex(COLOR_PATTERN)
      .describe('Color en hexadecimal, por ejemplo #16a34a.')
      .optional(),
  })
  .strict();

const CREATE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  categoryId: { type: 'string' },
  name: { type: 'string' },
  type: { type: 'string' },
  parentId: { type: ['string', 'null'] },
};

export function categoryCreateDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_category_create',
    moduleSlug: 'finance',
    title: 'Crear una categoría',
    version: 1,
    description:
      'Crea una categoría propia de gasto o de ingreso. Úsala cuando el usuario quiera clasificar algo que ninguna categoría existente cubre. Se deshace mandándola a la papelera.',
    input: financeActionInput(CREATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...CREATE_RESULT_PROPERTIES },
      required: Object.keys(CREATE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    undo,
    undoCheck,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || typeof output.categoryId !== 'string') {
        throw new Error('Finance category output is invalid');
      }
      return output;
    },
  });
}

export async function executeCategoryCreate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = CREATE_INPUT.parse(args);
  const parent = input.parentId
    ? await requireOwnedCategory({ facade, userId, categoryId: input.parentId })
    : null;
  const created = await facade.createCategory(userId, {
    name: input.name,
    type: input.type ?? parent?.type ?? 'EXPENSE',
    ...(parent ? { parentId: parent.id } : {}),
    ...(input.icon ? { icon: input.icon } : {}),
    ...(input.color ? { color: input.color } : {}),
  });
  return {
    categoryId: created.id,
    name: created.name,
    type: created.type,
    parentId: created.parentId,
  };
}

function appliedCategoryId({ payload }: AiActionUndoInput): string {
  const categoryId = payload.categoryId;
  if (typeof categoryId === 'string' && categoryId) {
    return categoryId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no categoryId',
    {},
  );
}

/** Deshacer solo procede mientras la categoría siga siendo del usuario. */
export function categoryCreateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const categoryId = appliedCategoryId(input);
    const categories = await facade.listCategories(ctx.userId);
    const category = categories.find(
      (candidate) => candidate.id === categoryId,
    );
    if (!category) {
      return 'UNDO_TARGET_MISSING';
    }
    return category.isSystem ? 'UNDO_TARGET_CHANGED' : null;
  };
}

/** La inversa: la categoría cae en la papelera y se puede restaurar. */
export function categoryCreateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const categoryId = appliedCategoryId(input);
    await facade.deleteCategory(ctx.userId, categoryId);
    return { categoryId, deleted: true };
  };
}
