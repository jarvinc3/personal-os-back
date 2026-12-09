import {
  AiCapabilityError,
  defineAiAction,
  type AiActionHandler,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import type { CreateTransactionCommand } from '../ledger/application/commands/ledger.commands';
import { resolveLocalMoment } from '../shared/domain/local-day';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
import {
  appliedTransactionId,
  findTransaction,
  requireOwnedAccount,
  requireOwnedCard,
  requireOwnedCategory,
  type OwnedAccount,
  type OwnedCard,
} from './finance-ai-targets';
import {
  transactionView,
  transactionViewSchema,
  validateTransactionView,
} from './finance-ai-views';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MERCHANT_MAX_CHARS = 200;
const DESCRIPTION_MAX_CHARS = 200;
const NOTES_MAX_CHARS = 500;

/** Movimientos que un gasto o ingreso puede registrar. */
const CREATE_TYPES = ['DEBIT', 'CREDIT'] as const;

/** La categoría tiene que ser del mismo lado del movimiento. */
const CATEGORY_TYPE_BY_TRANSACTION_TYPE = {
  DEBIT: 'EXPENSE',
  CREDIT: 'INCOME',
} as const;

const CREATE_INPUT = z
  .object({
    type: z
      .enum(CREATE_TYPES)
      .describe('DEBIT registra un gasto; CREDIT registra un ingreso.'),
    amount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Importe con dos decimales, mayor que cero.'),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .describe('Moneda del importe; si se omite, la moneda base del usuario.')
      .optional(),
    accountId: z
      .string()
      .uuid()
      .describe('Cuenta del movimiento, de finance_account_list.')
      .optional(),
    cardId: z
      .string()
      .uuid()
      .describe('Tarjeta del movimiento, de finance_card_list.')
      .optional(),
    transactionDate: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Día del movimiento (AAAA-MM-DD); si se omite, hoy.')
      .optional(),
    merchant: z
      .string()
      .trim()
      .min(1)
      .max(MERCHANT_MAX_CHARS)
      .describe('Comercio donde ocurrió, tal como lo dictó el usuario.')
      .optional(),
    description: z.string().trim().min(1).max(DESCRIPTION_MAX_CHARS).optional(),
    notes: z.string().trim().max(NOTES_MAX_CHARS).optional(),
    categoryId: z
      .string()
      .uuid()
      .describe('Categoría del movimiento, de finance_category_list.')
      .optional(),
  })
  .strict()
  .refine(
    (value) => Boolean(value.accountId) !== Boolean(value.cardId),
    'Indica exactamente uno de accountId o cardId',
  )
  .refine(
    (value) => toMoney(value.amount).greaterThan(0),
    'El importe debe ser mayor que cero',
  );

export function transactionCreateDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_transaction_create',
    moduleSlug: 'finance',
    title: 'Registrar un gasto o ingreso',
    version: 1,
    description:
      'Registra un gasto (DEBIT) o un ingreso (CREDIT) en una cuenta o tarjeta del usuario. Elige accountId, cardId y categoryId con finance_account_list, finance_card_list y finance_category_list: no inventes ids. Se deshace con la reversión del movimiento, que conserva el original.',
    input: financeActionInput(CREATE_INPUT),
    outputSchema: transactionViewSchema(),
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    undo,
    undoCheck,
    validateOutput: validateTransactionView,
  });
}

export async function executeTransactionCreate({
  facade,
  userId,
  timeZone,
  now,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  timeZone: string;
  now: Date;
  args: unknown;
}): Promise<JsonObject> {
  const input = CREATE_INPUT.parse(args);
  const targets = await requireCreateTargets({ facade, userId, input });
  const transactionDate = resolveLocalMoment({
    timezone: timeZone,
    date: input.transactionDate,
    now,
  });
  const created = await facade.createTransaction(
    userId,
    createCommand({ input, targets, transactionDate }),
    'AI',
  );
  return transactionView({
    row: created,
    categoryName:
      created.categoryId && created.categoryId === targets.category?.id
        ? targets.category.name
        : null,
  });
}

type CreateTargets = {
  account: OwnedAccount | null;
  card: OwnedCard | null;
  category: Awaited<ReturnType<FinanceFacade['listCategories']>>[number] | null;
};

/**
 * Comprueba que el movimiento apunte a datos propios y que la categoría sea del
 * mismo lado del movimiento, antes de escribir nada.
 */
async function requireCreateTargets({
  facade,
  userId,
  input,
}: {
  facade: FinanceFacade;
  userId: string;
  input: z.infer<typeof CREATE_INPUT>;
}): Promise<CreateTargets> {
  const account = input.accountId
    ? await requireOwnedAccount({ facade, userId, accountId: input.accountId })
    : null;
  const card = input.cardId
    ? await requireOwnedCard({ facade, userId, cardId: input.cardId })
    : null;
  const category = input.categoryId
    ? await requireOwnedCategory({
        facade,
        userId,
        categoryId: input.categoryId,
      })
    : null;
  const expectedCategoryType = CATEGORY_TYPE_BY_TRANSACTION_TYPE[input.type];
  if (category && category.type !== expectedCategoryType) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      `Category ${category.id} is ${category.type}, not ${expectedCategoryType}`,
      { categoryId: category.id },
    );
  }
  return { account, card, category };
}

/** El movimiento que el usuario pidió, listo para el caso de uso del libro. */
function createCommand({
  input,
  targets,
  transactionDate,
}: {
  input: z.infer<typeof CREATE_INPUT>;
  targets: CreateTargets;
  transactionDate: Date;
}): CreateTransactionCommand {
  return {
    ...(targets.account ? { accountId: targets.account.id } : {}),
    ...(targets.card ? { cardId: targets.card.id } : {}),
    type: input.type,
    // El importe ya viene validado con dos decimales y no pasa por aritmética.
    amount: toMoney(input.amount).toNumber(),
    ...(input.currency ? { currency: input.currency } : {}),
    transactionDate: transactionDate.toISOString(),
    ...(input.merchant ? { merchant: input.merchant } : {}),
    ...(input.description ? { description: input.description } : {}),
    ...(input.notes ? { notes: input.notes } : {}),
    ...(targets.category ? { categoryId: targets.category.id } : {}),
  };
}

/**
 * Solo se deshace mientras el movimiento siga como lo dejó la acción: si alguien
 * lo editó, lo reversó o lo unió a una transferencia, se respeta ese cambio.
 */
export function transactionCreateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const transactionId = appliedTransactionId(input);
    const current = await findTransaction({
      facade,
      userId: ctx.userId,
      transactionId,
    });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    if (current.status === 'REVERSED' || current.transferGroupId) {
      return 'UNDO_TARGET_CHANGED';
    }
    const appliedAmount = input.appliedResult?.amount;
    const currentAmount = toMoney(current.amount).toFixed(2);
    return appliedAmount === currentAmount ? null : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa: el dominio reversa el movimiento y el original queda guardado. */
export function transactionCreateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const transactionId = appliedTransactionId(input);
    const reversed = await facade.reverseTransaction(ctx.userId, transactionId);
    return {
      transactionId: reversed.id,
      status: reversed.status,
    };
  };
}
