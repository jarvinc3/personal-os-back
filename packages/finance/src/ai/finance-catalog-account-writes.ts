import { NotFoundException } from '@nestjs/common';
import {
  AiCapabilityError,
  defineAiAction,
  type AiActionHandler,
  type AiActionPreview,
  type AiActionPreviewHandler,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import type { CreateAccountDto } from '../catalog/presentation/dto/create-account.dto';
import type { UpdateAccountDto } from '../catalog/presentation/dto/update-account.dto';
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
import { financePreview } from './finance-ai-preview';
import { runFinanceMutation } from './finance-ai-errors';
import { asObject, moneyText } from './finance-ai-views';

const NAME_MAX_CHARS = 120;
const COLOR_MAX_CHARS = 32;
const ACCOUNT_TYPES = ['CHECKING', 'SAVINGS', 'CASH', 'INVESTMENT'] as const;
const LAST_FOUR_PATTERN = /^\d{4}$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const CASH_TYPE = 'CASH';

const ACCOUNT_FIELDS = [
  'name',
  'type',
  'institutionId',
  'accountNumberLast4',
  'currency',
  'color',
  'isDefaultForInstitution',
  'isActive',
] as const;

type AccountField = (typeof ACCOUNT_FIELDS)[number];

type AccountView = Awaited<ReturnType<FinanceFacade['getAccount']>>;

const ACCOUNT_NUMBER_LAST4 = z.string().regex(LAST_FOUR_PATTERN);

const ACCOUNT_INPUT_FIELDS = {
  name: z.string().max(NAME_MAX_CHARS).optional(),
  type: z.enum(ACCOUNT_TYPES).optional(),
  institutionId: z.string().uuid().optional(),
  accountNumberLast4: ACCOUNT_NUMBER_LAST4.describe(
    'Últimos cuatro dígitos de la cuenta.',
  ).optional(),
  currency: z.string().regex(CURRENCY_PATTERN).optional(),
  color: z.string().max(COLOR_MAX_CHARS).optional(),
  isDefaultForInstitution: z.boolean().optional(),
};

const CREATE_INPUT = z
  .object({
    name: z
      .string()
      .max(NAME_MAX_CHARS)
      .describe('Nombre visible de la cuenta, por ejemplo Ahorro.'),
    type: z
      .enum(ACCOUNT_TYPES)
      .describe('CHECKING, SAVINGS, INVESTMENT o CASH.'),
    institutionId: ACCOUNT_INPUT_FIELDS.institutionId.describe(
      'Institución de la cuenta, de finance_institution_list. Obligatoria salvo en CASH.',
    ),
    accountNumberLast4: ACCOUNT_INPUT_FIELDS.accountNumberLast4,
    currency: ACCOUNT_INPUT_FIELDS.currency.describe(
      'Moneda ISO 4217; si se omite, la del sistema.',
    ),
    color: ACCOUNT_INPUT_FIELDS.color,
    isDefaultForInstitution:
      ACCOUNT_INPUT_FIELDS.isDefaultForInstitution.describe(
        'Marca la cuenta como destino por defecto de la institución.',
      ),
  })
  .strict()
  .refine(
    (value) =>
      value.type === CASH_TYPE || typeof value.institutionId === 'string',
    'CHECKING, SAVINGS e INVESTMENT requieren institutionId',
  )
  .refine(
    (value) =>
      value.type !== CASH_TYPE || value.accountNumberLast4 === undefined,
    'Una cuenta CASH no lleva accountNumberLast4',
  );

const UPDATE_INPUT = z
  .object({
    accountId: z
      .string()
      .uuid()
      .describe('Cuenta a editar, de finance_account_list.'),
    ...ACCOUNT_INPUT_FIELDS,
    accountNumberLast4: ACCOUNT_NUMBER_LAST4.describe(
      'Últimos cuatro dígitos de la cuenta. Enviar null quita el número cuando la cuenta lo permite.',
    )
      .nullable()
      .optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.type === undefined ||
      value.type === CASH_TYPE ||
      typeof value.institutionId === 'string',
    'CHECKING, SAVINGS e INVESTMENT requieren institutionId',
  )
  .refine(
    (value) =>
      value.type === undefined ||
      value.type !== CASH_TYPE ||
      value.accountNumberLast4 === undefined,
    'Una cuenta CASH no lleva accountNumberLast4',
  );

const ACCOUNT_RESULT_PROPERTIES: Record<string, JsonObject> = {
  accountId: { type: 'string' },
  name: { type: 'string' },
  type: { type: 'string' },
  currency: { type: 'string' },
  balance: { type: 'string' },
  institutionId: { type: ['string', 'null'] },
  institutionName: { type: ['string', 'null'] },
  accountNumberLast4: { type: ['string', 'null'] },
  isDefaultForInstitution: { type: 'boolean' },
  color: { type: ['string', 'null'] },
  isActive: { type: 'boolean' },
};

const PREVIOUS_PROPERTIES: Record<string, JsonObject> = {
  name: { type: 'string' },
  type: { type: 'string' },
  institutionId: { type: ['string', 'null'] },
  accountNumberLast4: { type: ['string', 'null'] },
  currency: { type: 'string' },
  color: { type: ['string', 'null'] },
  isDefaultForInstitution: { type: 'boolean' },
  isActive: { type: 'boolean' },
};

export function accountCreateDefinition({
  handler,
  preview,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  preview: AiActionPreviewHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_account_create',
    moduleSlug: 'finance',
    title: 'Crear una cuenta',
    version: 1,
    description:
      'Crea una cuenta propia en una institución existente. Las cuentas que no son CASH piden institutionId; accountNumberLast4 es opcional en inversión y en instituciones billetera digital, y obligatorio en corriente o ahorros de otras instituciones. Elige la institución con finance_institution_list y no inventes ids. Se deshace mandándola a la papelera.',
    input: financeActionInput(CREATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...ACCOUNT_RESULT_PROPERTIES },
      required: Object.keys(ACCOUNT_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    preview,
    undo,
    undoCheck,
    validateOutput: validateAccountResult,
  });
}

export function accountUpdateDefinition({
  handler,
  preview,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  preview: AiActionPreviewHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_account_update',
    moduleSlug: 'finance',
    title: 'Editar una cuenta',
    version: 1,
    description:
      'Cambia el nombre, el tipo, la institución, la moneda, el color, los últimos cuatro dígitos o el estado de una cuenta propia. accountNumberLast4: null quita el número cuando la cuenta o su institución lo permiten. Se deshace devolviendo los valores anteriores, si nadie los cambió después.',
    input: financeActionInput(UPDATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        ...ACCOUNT_RESULT_PROPERTIES,
        changed: { type: 'array', items: { type: 'string' } },
        previous: {
          type: 'object',
          properties: { ...PREVIOUS_PROPERTIES },
          required: Object.keys(PREVIOUS_PROPERTIES),
          additionalProperties: false,
        },
      },
      required: [
        ...Object.keys(ACCOUNT_RESULT_PROPERTIES),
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
    preview,
    undo,
    undoCheck,
    validateOutput(value) {
      const output = validateAccountResult(value);
      if (!Array.isArray(output.changed) || !asObject(output.previous)) {
        throw new Error('Finance account update output is invalid');
      }
      return output;
    },
  });
}

function validateAccountResult(value: unknown): JsonObject {
  const output = asObject(value);
  if (
    !output ||
    typeof output.accountId !== 'string' ||
    typeof output.name !== 'string'
  ) {
    throw new Error('Finance account output is invalid');
  }
  return output;
}

async function readAccount({
  facade,
  userId,
  accountId,
}: {
  facade: FinanceFacade;
  userId: string;
  accountId: string;
}): Promise<AccountView> {
  return runFinanceMutation({
    notFoundCode: 'ACCOUNT_OR_CARD_NOT_FOUND',
    run: () => facade.getAccount(userId, accountId),
  });
}

export async function previewAccountCreate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = CREATE_INPUT.parse(args);
  const institutionId = input.institutionId;
  if (institutionId) {
    await runFinanceMutation({
      notFoundCode: 'INSTITUTION_NOT_FOUND',
      run: () => facade.getInstitution(ctx.userId, institutionId),
    });
  }
  return financePreview({
    summary: `Se crea la cuenta ${input.name} de tipo ${input.type}${input.currency ? ` en ${input.currency}` : ''}`,
    total: 1,
    examples: [
      {
        label: input.name,
        detail: input.institutionId
          ? 'cuenta en la institución elegida'
          : 'cuenta de efectivo',
      },
    ],
    warnings: [],
  });
}

export async function executeAccountCreate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = CREATE_INPUT.parse(args);
  const created = await runFinanceMutation({
    notFoundCode: 'INSTITUTION_NOT_FOUND',
    run: () => facade.createAccount(userId, createAccountCommand(input)),
  });
  return accountResult(created);
}

function createAccountCommand(
  input: z.infer<typeof CREATE_INPUT>,
): CreateAccountDto {
  return {
    name: input.name,
    type: input.type,
    ...(input.institutionId ? { institutionId: input.institutionId } : {}),
    ...(input.accountNumberLast4
      ? { accountNumberLast4: input.accountNumberLast4 }
      : {}),
    ...(input.currency ? { currency: input.currency } : {}),
    ...(input.color !== undefined ? { color: input.color } : {}),
    ...(input.isDefaultForInstitution !== undefined
      ? { isDefaultForInstitution: input.isDefaultForInstitution }
      : {}),
  };
}

export async function executeAccountUpdate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPDATE_INPUT.parse(args);
  const current = await readAccount({
    facade,
    userId,
    accountId: input.accountId,
  });
  const changed = changedAccountFields(input);
  const updated = await runFinanceMutation({
    notFoundCode: 'ACCOUNT_OR_CARD_NOT_FOUND',
    run: () =>
      facade.updateAccount(
        userId,
        input.accountId,
        accountUpdateCommand(input, changed),
      ),
  });
  return {
    ...accountResult(updated),
    changed: [...changed],
    previous: previousAccountValues(current),
  };
}

function changedAccountFields(
  input: z.infer<typeof UPDATE_INPUT>,
): AccountField[] {
  return ACCOUNT_FIELDS.filter((field) => input[field] !== undefined);
}

function accountUpdateCommand(
  input: z.infer<typeof UPDATE_INPUT>,
  changed: readonly AccountField[],
): UpdateAccountDto {
  const command: UpdateAccountDto = {};
  for (const field of changed) {
    command[field] = input[field] as never;
  }
  return command;
}

function previousAccountValues(
  account: AccountView,
): Record<AccountField, string | boolean | null> {
  return {
    name: account.name,
    type: account.type,
    institutionId: account.institutionId,
    accountNumberLast4: account.accountNumberLast4,
    currency: account.currency,
    color: account.color,
    isDefaultForInstitution: account.isDefaultForInstitution,
    isActive: account.isActive,
  };
}

function accountResult(account: AccountView): JsonObject {
  return {
    accountId: account.id,
    name: account.name,
    type: account.type,
    currency: account.currency,
    balance: moneyText(account.balance),
    institutionId: account.institutionId,
    institutionName: account.institutionName,
    accountNumberLast4: account.accountNumberLast4,
    isDefaultForInstitution: account.isDefaultForInstitution,
    color: account.color,
    isActive: account.isActive,
  };
}

export async function previewAccountUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = UPDATE_INPUT.parse(args);
  const account = await readAccount({
    facade,
    userId: ctx.userId,
    accountId: input.accountId,
  });
  const changed = changedAccountFields(input);
  return financePreview({
    summary:
      changed.length > 0
        ? `Se actualiza la cuenta ${account.name}: ${changed.join(', ')}`
        : `Se revisa la cuenta ${account.name} sin cambios`,
    total: 1,
    examples: [{ label: account.name, detail: moneyText(account.balance) }],
    warnings: [],
  });
}

function storedAccountId({ payload }: AiActionUndoInput): string {
  const accountId = payload.accountId;
  if (typeof accountId === 'string' && accountId) {
    return accountId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no accountId',
    {},
  );
}

async function findAccount({
  facade,
  userId,
  accountId,
}: {
  facade: FinanceFacade;
  userId: string;
  accountId: string;
}): Promise<AccountView | null> {
  return facade.getAccount(userId, accountId).catch((error: unknown) => {
    if (error instanceof NotFoundException) {
      return null;
    }
    throw error;
  });
}

/** Deshacer crear procede mientras la cuenta siga existiendo. */
export function accountCreateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const accountId = createdAccountId(input);
    const account = await findAccount({
      facade,
      userId: ctx.userId,
      accountId,
    });
    return account ? null : 'UNDO_TARGET_MISSING';
  };
}

function createdAccountId({
  appliedResult,
  payload,
}: AiActionUndoInput): string {
  const accountId = appliedResult?.accountId ?? payload.accountId;
  if (typeof accountId === 'string' && accountId) {
    return accountId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no accountId',
    {},
  );
}

/** La inversa de crear: la cuenta cae en la papelera y se puede restaurar. */
export function accountCreateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const accountId = createdAccountId(input);
    await facade.deleteEntity(ctx.userId, { kind: 'account', id: accountId });
    return { accountId, deleted: true };
  };
}

type StoredAccountUpdate = {
  accountId: string;
  changed: AccountField[];
  previous: Record<string, unknown> | null;
};

function storedAccountUpdate(input: AiActionUndoInput): StoredAccountUpdate {
  const accountId = storedAccountId(input);
  const applied = input.appliedResult ?? input.payload;
  const changed = applied.changed;
  if (!Array.isArray(changed)) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no changed account fields',
      {},
    );
  }
  return {
    accountId,
    changed: changed.filter((field): field is AccountField =>
      ACCOUNT_FIELDS.includes(field as AccountField),
    ),
    previous: asObject(applied.previous),
  };
}

function sameAccountValue({
  field,
  current,
  applied,
}: {
  field: AccountField;
  current: AccountView;
  applied: JsonObject;
}): boolean {
  return current[field] === applied[field];
}

/** Se deshace solo si la cuenta sigue con los valores que dejó la acción. */
export function accountUpdateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedAccountUpdate(input);
    const current = await findAccount({
      facade,
      userId: ctx.userId,
      accountId: stored.accountId,
    });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asObject(input.appliedResult) ?? {};
    const untouched = stored.changed.every((field) =>
      sameAccountValue({ field, current, applied }),
    );
    return untouched ? null : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa: devuelve cada campo tocado al valor que tenía antes. */
export function accountUpdateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedAccountUpdate(input);
    if (!stored.previous) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        'The stored action has no previous account values',
        {},
      );
    }
    const command = restoreAccountCommand(stored.previous, stored.changed);
    await runFinanceMutation({
      notFoundCode: 'ACCOUNT_OR_CARD_NOT_FOUND',
      run: () => facade.updateAccount(ctx.userId, stored.accountId, command),
    });
    return { accountId: stored.accountId, restored: [...stored.changed] };
  };
}

function restoreAccountCommand(
  previous: Record<string, unknown>,
  changed: readonly AccountField[],
): UpdateAccountDto {
  const command: UpdateAccountDto = {};
  for (const field of changed) {
    command[field] = previous[field] as never;
  }
  return command;
}
