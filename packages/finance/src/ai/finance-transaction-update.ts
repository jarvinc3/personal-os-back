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
import type { UpdateTransactionCommand } from '../ledger/application/commands/ledger.commands';
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
import {
  findTransaction,
  requireOwnedCategory,
  requireOwnedTransaction,
} from './finance-ai-targets';
import {
  asObject,
  categoryNameMap,
  transactionView,
  TRANSACTION_VIEW_PROPERTIES,
} from './finance-ai-views';

const MERCHANT_MAX_CHARS = 200;
const DESCRIPTION_MAX_CHARS = 200;
const NOTES_MAX_CHARS = 500;

/** Los campos del movimiento que esta acción completa o corrige. */
const EDITABLE_FIELDS = [
  'categoryId',
  'merchant',
  'description',
  'notes',
] as const;

type EditableField = (typeof EDITABLE_FIELDS)[number];

const UPDATE_INPUT = z
  .object({
    transactionId: z
      .string()
      .uuid()
      .describe('Id del movimiento, de finance_transaction_list.'),
    categoryId: z
      .string()
      .uuid()
      .nullable()
      .describe('Categoría nueva; null la quita.')
      .optional(),
    merchant: z
      .string()
      .trim()
      .min(1)
      .max(MERCHANT_MAX_CHARS)
      .nullable()
      .describe('Comercio; null lo quita.')
      .optional(),
    description: z
      .string()
      .trim()
      .min(1)
      .max(DESCRIPTION_MAX_CHARS)
      .nullable()
      .describe('Descripción; null la quita.')
      .optional(),
    notes: z
      .string()
      .trim()
      .max(NOTES_MAX_CHARS)
      .nullable()
      .describe('Notas; null las quita.')
      .optional(),
  })
  .strict()
  .refine(
    (value) => EDITABLE_FIELDS.some((field) => value[field] !== undefined),
    'Indica al menos un campo para cambiar',
  );

const NULLABLE_STRING: JsonObject = { type: ['string', 'null'] };

const PREVIOUS_PROPERTIES: Record<string, JsonObject> = {
  categoryId: NULLABLE_STRING,
  merchant: NULLABLE_STRING,
  description: NULLABLE_STRING,
  notes: NULLABLE_STRING,
};

export function transactionUpdateDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_transaction_update',
    moduleSlug: 'finance',
    title: 'Categorizar o completar un movimiento',
    version: 1,
    description:
      'Cambia la categoría, el comercio, la descripción o las notas de un movimiento propio. Úsala para ponerle categoría a un gasto que llegó sin ella o para completar el comercio. Se deshace devolviendo los valores anteriores, si nadie los cambió después.',
    input: financeActionInput(UPDATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        ...TRANSACTION_VIEW_PROPERTIES,
        changed: { type: 'array', items: { type: 'string' } },
        previous: {
          type: 'object',
          properties: { ...PREVIOUS_PROPERTIES },
          required: Object.keys(PREVIOUS_PROPERTIES),
          additionalProperties: false,
        },
      },
      required: [
        ...Object.keys(TRANSACTION_VIEW_PROPERTIES),
        'changed',
        'previous',
      ],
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
      if (
        !output ||
        typeof output.transactionId !== 'string' ||
        !Array.isArray(output.changed) ||
        !asObject(output.previous)
      ) {
        throw new Error('Finance transaction update output is invalid');
      }
      return output;
    },
  });
}

export async function executeTransactionUpdate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPDATE_INPUT.parse(args);
  const current = await requireOwnedTransaction({
    facade,
    userId,
    transactionId: input.transactionId,
  });
  const changed = EDITABLE_FIELDS.filter((field) => input[field] !== undefined);
  const command = updateCommand(input, changed);
  const category = command.categoryId
    ? await requireOwnedCategory({
        facade,
        userId,
        categoryId: command.categoryId,
      })
    : null;
  const updated = await facade.updateTransaction(
    userId,
    input.transactionId,
    command,
  );
  const categoryNames = categoryNameMap(
    category ? [category] : await facade.listCategories(userId),
  );
  return {
    ...transactionView({
      row: updated,
      categoryName: updated.categoryId
        ? (categoryNames.get(updated.categoryId) ?? null)
        : null,
    }),
    changed: [...changed],
    previous: previousValues(current),
  };
}

/** Solo los campos pedidos: un cambio no borra lo que la acción no nombró. */
function updateCommand(
  input: z.infer<typeof UPDATE_INPUT>,
  changed: readonly EditableField[],
): UpdateTransactionCommand {
  const command: UpdateTransactionCommand = {};
  for (const field of changed) {
    command[field] = input[field] ?? null;
  }
  return command;
}

function previousValues(
  current: Awaited<ReturnType<FinanceFacade['getTransaction']>>,
): Record<EditableField, string | null> {
  return {
    categoryId: current.categoryId,
    merchant: current.merchant,
    description: current.description,
    notes: current.notes,
  };
}

function storedUpdate({ payload }: AiActionUndoInput): {
  transactionId: string;
  changed: EditableField[];
  previous: Record<string, unknown>;
} {
  const { transactionId, changed } = payload;
  const previous = asObject(payload.previous);
  if (
    typeof transactionId !== 'string' ||
    !Array.isArray(changed) ||
    !previous
  ) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no previous values',
      {},
    );
  }
  return {
    transactionId,
    changed: changed.filter((field): field is EditableField =>
      EDITABLE_FIELDS.includes(field as EditableField),
    ),
    previous,
  };
}

/**
 * Se deshace solo si el movimiento sigue con los valores que dejó la acción; un
 * cambio posterior se respeta y se informa.
 */
export function transactionUpdateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedUpdate(input);
    const current = await findTransaction({
      facade,
      userId: ctx.userId,
      transactionId: stored.transactionId,
    });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asObject(input.appliedResult) ?? {};
    const untouched = stored.changed.every(
      (field) => current[field] === applied[field],
    );
    return untouched ? null : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa: devuelve cada campo tocado al valor que tenía antes. */
export function transactionUpdateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedUpdate(input);
    const command: UpdateTransactionCommand = {};
    for (const field of stored.changed) {
      command[field] = stored.previous[field] as string | null;
    }
    const restored = await facade.updateTransaction(
      ctx.userId,
      stored.transactionId,
      command,
    );
    return {
      transactionId: restored.id,
      restored: [...stored.changed],
    };
  };
}
