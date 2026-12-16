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
import type { CreateLoanDto } from '../planning/presentation/dto/create-loan.dto';
import type { CreateReceivableDto } from '../planning/presentation/dto/create-receivable.dto';
import type { UpdateLoanDto } from '../planning/presentation/dto/update-loan.dto';
import type { UpdateReceivableDto } from '../planning/presentation/dto/update-receivable.dto';
import { isoDay } from '../shared/domain/local-day';
import { decimalToNullableString } from '../shared/domain/mappers';
import { toMoney, type MoneyLike } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import {
  ALWAYS_CONFIRM,
  REVERSIBLE_WRITE_CONFIRMATION,
} from './finance-ai-confirmation';
import { runFinanceMutation } from './finance-ai-errors';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewMoney,
} from './finance-ai-preview';
import {
  requireOwnedAccount,
  requireOwnedLoan,
  requireOwnedReceivable,
} from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';
import {
  LOAN_VIEW_PROPERTIES,
  RECEIVABLE_VIEW_PROPERTIES,
  loanView,
  receivableView,
  validateLoanView,
  validateReceivableView,
} from './finance-planning-views';

const MONEY_PATTERN = /^-?\d+(\.\d{1,2})?$/;
const NON_NEGATIVE_MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const NAME_MAX_CHARS = 120;
const NOTES_MAX_CHARS = 500;
const DESCRIPTION_MAX_CHARS = 120;
const INSTALLMENT_FREQS = ['WEEKLY', 'BIWEEKLY', 'MONTHLY'] as const;
const RATE_TYPES = ['FIXED', 'VARIABLE'] as const;
const RECEIVABLE_STATUSES = [
  'PENDING',
  'PARTIAL',
  'PAID',
  'CANCELLED',
  'WRITTEN_OFF',
] as const;

const LOAN_FIELDS = [
  'name',
  'lenderName',
  'institutionId',
  'accountId',
  'originalAmount',
  'currentBalance',
  'currency',
  'installmentAmount',
  'installmentFreq',
  'totalInstallments',
  'paidInstallments',
  'nextDueDate',
  'interestRate',
  'notes',
  'rateType',
  'insuranceAmount',
  'prepaymentPenaltyPct',
  'disbursementDate',
  'isActive',
] as const;
type LoanField = (typeof LOAN_FIELDS)[number];

const RECEIVABLE_FIELDS = [
  'debtorName',
  'description',
  'amount',
  'currency',
  'dueDate',
  'status',
] as const;
type ReceivableField = (typeof RECEIVABLE_FIELDS)[number];

type LoanView = Awaited<ReturnType<FinanceFacade['getLoan']>>;
type ReceivableView = Awaited<ReturnType<FinanceFacade['getReceivable']>>;

const LOAN_OPTIONAL_FIELDS = {
  name: z
    .string()
    .max(NAME_MAX_CHARS)
    .nullable()
    .describe('Alias opcional del préstamo.')
    .optional(),
  lenderName: z.string().max(NAME_MAX_CHARS).optional(),
  institutionId: z.string().uuid().optional(),
  accountId: z.string().uuid().optional(),
  originalAmount: z.string().regex(MONEY_PATTERN).optional(),
  currentBalance: z.string().regex(MONEY_PATTERN).optional(),
  currency: z.string().regex(CURRENCY_PATTERN).optional(),
  installmentAmount: z.string().regex(MONEY_PATTERN).optional(),
  installmentFreq: z.enum(INSTALLMENT_FREQS).optional(),
  totalInstallments: z.number().int().min(1).optional(),
  paidInstallments: z.number().int().min(0).optional(),
  nextDueDate: z.string().regex(DATE_ONLY_PATTERN).optional(),
  interestRate: z.number().min(0).max(1).nullable().optional(),
  notes: z.string().max(NOTES_MAX_CHARS).nullable().optional(),
  rateType: z.enum(RATE_TYPES).optional(),
  insuranceAmount: z
    .string()
    .regex(NON_NEGATIVE_MONEY_PATTERN)
    .nullable()
    .optional(),
  prepaymentPenaltyPct: z.number().min(0).max(1).nullable().optional(),
  disbursementDate: z.string().regex(DATE_ONLY_PATTERN).nullable().optional(),
  isActive: z.boolean().optional(),
};

const CREATE_LOAN_INPUT = z
  .object({
    name: LOAN_OPTIONAL_FIELDS.name,
    lenderName: z
      .string()
      .max(NAME_MAX_CHARS)
      .describe('Prestamista, por ejemplo Banco Uno.'),
    institutionId: LOAN_OPTIONAL_FIELDS.institutionId,
    accountId: LOAN_OPTIONAL_FIELDS.accountId.describe(
      'Cuenta de pago del préstamo, de finance_account_list.',
    ),
    originalAmount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Capital original, con dos decimales y mayor que cero.'),
    currentBalance: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Saldo pendiente, con dos decimales y sin superar el capital.'),
    currency: LOAN_OPTIONAL_FIELDS.currency.describe(
      'Moneda; si se omite, la moneda base del usuario.',
    ),
    installmentAmount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Importe de cada cuota, mayor que cero.'),
    installmentFreq: z
      .enum(INSTALLMENT_FREQS)
      .describe('WEEKLY, BIWEEKLY o MONTHLY.'),
    totalInstallments: z.number().int().min(1),
    paidInstallments: z.number().int().min(0).optional(),
    nextDueDate: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Próximo vencimiento (AAAA-MM-DD).'),
    interestRate: LOAN_OPTIONAL_FIELDS.interestRate.describe(
      'Tasa anual como fracción 0 a 1, por ejemplo 0.18.',
    ),
    notes: LOAN_OPTIONAL_FIELDS.notes,
    rateType: LOAN_OPTIONAL_FIELDS.rateType,
    insuranceAmount: LOAN_OPTIONAL_FIELDS.insuranceAmount,
    prepaymentPenaltyPct: LOAN_OPTIONAL_FIELDS.prepaymentPenaltyPct,
    disbursementDate: LOAN_OPTIONAL_FIELDS.disbursementDate,
    disbursementAccountId: z
      .string()
      .uuid()
      .describe('Cuenta que recibe el capital desembolsado; acredita su saldo.')
      .optional(),
  })
  .strict()
  .refine(
    (value) => toMoney(value.originalAmount).greaterThan(0),
    'El capital original debe ser mayor que cero',
  )
  .refine(
    (value) => !toMoney(value.currentBalance).isNegative(),
    'El saldo no puede ser negativo',
  )
  .refine(
    (value) =>
      toMoney(value.currentBalance).lessThanOrEqualTo(
        toMoney(value.originalAmount),
      ),
    'El saldo no puede superar el capital original',
  )
  .refine(
    (value) => toMoney(value.installmentAmount).greaterThan(0),
    'La cuota debe ser mayor que cero',
  )
  .refine(
    (value) => (value.paidInstallments ?? 0) <= value.totalInstallments,
    'Las cuotas pagadas no pueden superar el total',
  );

const UPDATE_LOAN_INPUT = z
  .object({
    loanId: z
      .string()
      .uuid()
      .describe('Préstamo a editar, de finance_loan_list.'),
    ...LOAN_OPTIONAL_FIELDS,
  })
  .strict()
  .refine(
    (value) =>
      value.currentBalance === undefined ||
      value.originalAmount === undefined ||
      toMoney(value.currentBalance).lessThanOrEqualTo(
        toMoney(value.originalAmount),
      ),
    'El saldo no puede superar el capital original',
  );

const CREATE_RECEIVABLE_INPUT = z
  .object({
    debtorName: z
      .string()
      .max(NAME_MAX_CHARS)
      .describe('Persona que debe el dinero.'),
    description: z
      .string()
      .trim()
      .min(1)
      .max(DESCRIPTION_MAX_CHARS)
      .describe('De qué es el cobro, en una frase.'),
    amount: z
      .string()
      .regex(NON_NEGATIVE_MONEY_PATTERN)
      .describe('Importe debido, con dos decimales.'),
    paidAmount: z
      .string()
      .regex(NON_NEGATIVE_MONEY_PATTERN)
      .describe('Lo ya cobrado, con dos decimales.')
      .optional(),
    status: z.enum(RECEIVABLE_STATUSES).optional(),
    currency: z
      .string()
      .regex(CURRENCY_PATTERN)
      .describe('Moneda; si se omite, DOP.')
      .optional(),
    dueDate: z
      .string()
      .regex(DATE_ONLY_PATTERN)
      .describe('Fecha de cobro (AAAA-MM-DD).')
      .optional(),
  })
  .strict();

const UPDATE_RECEIVABLE_INPUT = z
  .object({
    receivableId: z
      .string()
      .uuid()
      .describe('Cobro a editar, de finance_receivable_list.'),
    debtorName: z.string().max(NAME_MAX_CHARS).optional(),
    description: z.string().trim().min(1).max(DESCRIPTION_MAX_CHARS).optional(),
    amount: z.string().regex(NON_NEGATIVE_MONEY_PATTERN).optional(),
    status: z.enum(RECEIVABLE_STATUSES).optional(),
    currency: z.string().regex(CURRENCY_PATTERN).optional(),
    dueDate: z.string().regex(DATE_ONLY_PATTERN).optional(),
  })
  .strict();

const LOAN_CREATE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  ...LOAN_VIEW_PROPERTIES,
  disbursementAccountId: { type: ['string', 'null'] },
  disbursementTransactionId: { type: ['string', 'null'] },
};

const LOAN_PREVIOUS_PROPERTIES: Record<string, JsonObject> = {
  name: { type: ['string', 'null'] },
  lenderName: { type: 'string' },
  institutionId: { type: ['string', 'null'] },
  accountId: { type: ['string', 'null'] },
  originalAmount: { type: 'string' },
  currentBalance: { type: 'string' },
  currency: { type: 'string' },
  installmentAmount: { type: 'string' },
  installmentFreq: { type: 'string' },
  totalInstallments: { type: 'number' },
  paidInstallments: { type: 'number' },
  nextDueDate: { type: 'string' },
  interestRate: { type: ['string', 'null'] },
  notes: { type: ['string', 'null'] },
  rateType: { type: 'string' },
  insuranceAmount: { type: ['string', 'null'] },
  prepaymentPenaltyPct: { type: ['string', 'null'] },
  disbursementDate: { type: ['string', 'null'] },
  isActive: { type: 'boolean' },
};

const RECEIVABLE_PREVIOUS_PROPERTIES: Record<string, JsonObject> = {
  debtorName: { type: 'string' },
  description: { type: ['string', 'null'] },
  amount: { type: 'string' },
  currency: { type: 'string' },
  dueDate: { type: ['string', 'null'] },
  status: { type: 'string' },
};

export function loanCreateDefinition({
  handler,
  preview,
}: {
  handler: AiActionHandler;
  preview: AiActionPreviewHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_loan_create',
    moduleSlug: 'finance',
    title: 'Crear un préstamo',
    version: 1,
    description:
      'Registra un préstamo propio con su capital, saldo, cuota y calendario. Si indicas disbursementAccountId, el capital se acredita en esa cuenta. Mueve saldo y no se puede deshacer, así que siempre pide confirmación.',
    input: financeActionInput(CREATE_LOAN_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...LOAN_CREATE_RESULT_PROPERTIES },
      required: Object.keys(LOAN_CREATE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler,
    preview,
    validateOutput(value) {
      const output = asObject(value);
      if (!output) {
        throw new Error('Finance loan create output is invalid');
      }
      validateLoanView(output);
      if (
        !('disbursementAccountId' in output) ||
        !('disbursementTransactionId' in output)
      ) {
        throw new Error('Finance loan create output is invalid');
      }
      return output;
    },
  });
}

export function loanUpdateDefinition({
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
    id: 'finance_loan_update',
    moduleSlug: 'finance',
    title: 'Editar un préstamo',
    version: 1,
    description:
      'Cambia las condiciones de un préstamo propio: nombre, prestamista, institución, cuenta, capital, saldo, cuota, plazo, tasa, notas o estado. Se deshace devolviendo los valores anteriores, si nadie los cambió después.',
    input: financeActionInput(UPDATE_LOAN_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        ...LOAN_VIEW_PROPERTIES,
        changed: { type: 'array', items: { type: 'string' } },
        previous: {
          type: 'object',
          properties: { ...LOAN_PREVIOUS_PROPERTIES },
          required: Object.keys(LOAN_PREVIOUS_PROPERTIES),
          additionalProperties: false,
        },
      },
      required: [...Object.keys(LOAN_VIEW_PROPERTIES), 'changed', 'previous'],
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
      const output = asObject(value);
      if (!output) {
        throw new Error('Finance loan update output is invalid');
      }
      validateLoanView(output);
      if (!Array.isArray(output.changed) || !asObject(output.previous)) {
        throw new Error('Finance loan update output is invalid');
      }
      return output;
    },
  });
}

export function receivableCreateDefinition({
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
    id: 'finance_receivable_create',
    moduleSlug: 'finance',
    title: 'Crear un cobro',
    version: 1,
    description:
      'Registra un dinero que te deben, con su deudor, importe y fecha de cobro. Se deshace mandándolo a la papelera.',
    input: financeActionInput(CREATE_RECEIVABLE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...RECEIVABLE_VIEW_PROPERTIES },
      required: Object.keys(RECEIVABLE_VIEW_PROPERTIES),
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
    validateOutput: validateReceivableView,
  });
}

export function receivableUpdateDefinition({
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
    id: 'finance_receivable_update',
    moduleSlug: 'finance',
    title: 'Editar un cobro',
    version: 1,
    description:
      'Cambia el deudor, la descripción, el importe, la moneda, la fecha o el estado de un cobro propio. El importe cobrado solo cambia registrando pagos. Se deshace devolviendo los valores anteriores, si nadie los cambió después.',
    input: financeActionInput(UPDATE_RECEIVABLE_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        ...RECEIVABLE_VIEW_PROPERTIES,
        changed: { type: 'array', items: { type: 'string' } },
        previous: {
          type: 'object',
          properties: { ...RECEIVABLE_PREVIOUS_PROPERTIES },
          required: Object.keys(RECEIVABLE_PREVIOUS_PROPERTIES),
          additionalProperties: false,
        },
      },
      required: [
        ...Object.keys(RECEIVABLE_VIEW_PROPERTIES),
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
      const output = asObject(value);
      if (!output) {
        throw new Error('Finance receivable update output is invalid');
      }
      validateReceivableView(output);
      if (!Array.isArray(output.changed) || !asObject(output.previous)) {
        throw new Error('Finance receivable update output is invalid');
      }
      return output;
    },
  });
}

type RequiredLoanTerms = Pick<
  CreateLoanDto,
  | 'lenderName'
  | 'originalAmount'
  | 'currentBalance'
  | 'installmentAmount'
  | 'installmentFreq'
  | 'totalInstallments'
  | 'nextDueDate'
>;

type OptionalLoanTerms = Partial<Omit<CreateLoanDto, keyof RequiredLoanTerms>>;

function createLoanCommand(
  input: z.infer<typeof CREATE_LOAN_INPUT>,
): CreateLoanDto {
  return {
    ...requiredLoanTerms(input),
    ...loanAssignmentFields(input),
    ...loanOptionalTerms(input),
  };
}

function requiredLoanTerms(
  input: z.infer<typeof CREATE_LOAN_INPUT>,
): RequiredLoanTerms {
  return {
    lenderName: input.lenderName,
    originalAmount: toMoney(input.originalAmount).toNumber(),
    currentBalance: toMoney(input.currentBalance).toNumber(),
    installmentAmount: toMoney(input.installmentAmount).toNumber(),
    installmentFreq: input.installmentFreq,
    totalInstallments: input.totalInstallments,
    nextDueDate: input.nextDueDate,
  };
}

function loanAssignmentFields(
  input: z.infer<typeof CREATE_LOAN_INPUT>,
): OptionalLoanTerms {
  return {
    ...(input.institutionId ? { institutionId: input.institutionId } : {}),
    ...(input.accountId ? { accountId: input.accountId } : {}),
    ...(input.paidInstallments !== undefined
      ? { paidInstallments: input.paidInstallments }
      : {}),
    ...(input.disbursementAccountId
      ? { disbursementAccountId: input.disbursementAccountId }
      : {}),
  };
}

function loanOptionalTerms(
  input: z.infer<typeof CREATE_LOAN_INPUT>,
): OptionalLoanTerms {
  return {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.currency ? { currency: input.currency } : {}),
    ...(input.interestRate !== undefined
      ? { interestRate: input.interestRate }
      : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    ...(input.rateType ? { rateType: input.rateType } : {}),
    ...(input.insuranceAmount !== undefined && input.insuranceAmount !== null
      ? { insuranceAmount: toMoney(input.insuranceAmount).toNumber() }
      : {}),
    ...(input.prepaymentPenaltyPct !== undefined
      ? { prepaymentPenaltyPct: input.prepaymentPenaltyPct }
      : {}),
    ...(input.disbursementDate !== undefined && input.disbursementDate !== null
      ? { disbursementDate: input.disbursementDate }
      : {}),
  };
}

function loanCreateResult(loan: LoanView): JsonObject {
  return {
    ...loanView(loan),
    disbursementAccountId: loan.disbursementAccountId ?? null,
    disbursementTransactionId: loan.disbursementTransactionId ?? null,
  };
}

export async function executeLoanCreate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = CREATE_LOAN_INPUT.parse(args);
  const created = await runFinanceMutation({
    notFoundCode: 'LOAN_NOT_FOUND',
    run: () => facade.createLoan(userId, createLoanCommand(input)),
  });
  return loanCreateResult(created);
}

export async function previewLoanCreate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = CREATE_LOAN_INPUT.parse(args);
  const account = input.disbursementAccountId
    ? await requireOwnedAccount({
        facade,
        userId: ctx.userId,
        accountId: input.disbursementAccountId,
      })
    : null;
  const currency = input.currency ?? 'DOP';
  const examples = [
    {
      label: input.name ?? input.lenderName,
      detail: `${previewMoney(input.originalAmount, currency)} de capital`,
    },
  ];
  if (account) {
    const before = moneyText(account.balance);
    const after = toMoney(account.balance)
      .plus(toMoney(input.originalAmount))
      .toFixed(2);
    examples.push({
      label: account.name,
      detail: `Saldo ${before} → ${after}`,
    });
  }
  return financePreview({
    summary: account
      ? `Se crea el préstamo de ${input.lenderName} y se acreditan ${previewMoney(input.originalAmount, currency)} en ${account.name}`
      : `Se crea el préstamo de ${input.lenderName} por ${previewMoney(input.originalAmount, currency)}`,
    total: account ? 2 : 1,
    examples,
    warnings: [IRREVERSIBLE_WARNING],
  });
}

async function findLoan({
  facade,
  userId,
  loanId,
}: {
  facade: FinanceFacade;
  userId: string;
  loanId: string;
}): Promise<LoanView | null> {
  return facade.getLoan(userId, loanId).catch((error: unknown) => {
    if (error instanceof NotFoundException) {
      return null;
    }
    throw error;
  });
}

function changedLoanFields(
  input: z.infer<typeof UPDATE_LOAN_INPUT>,
): LoanField[] {
  return LOAN_FIELDS.filter((field) => input[field] !== undefined);
}

function loanPreviousValues(loan: LoanView): JsonObject {
  return {
    name: loan.name ?? null,
    lenderName: loan.lenderName,
    institutionId: loan.institutionId ?? null,
    accountId: loan.accountId ?? null,
    originalAmount: moneyText(loan.originalAmount),
    currentBalance: moneyText(loan.currentBalance),
    currency: loan.currency,
    installmentAmount: moneyText(loan.installmentAmount),
    installmentFreq: loan.installmentFreq,
    totalInstallments: loan.totalInstallments,
    paidInstallments: loan.paidInstallments,
    nextDueDate: isoDay(loan.nextDueDate),
    interestRate: decimalToNullableString(loan.interestRate),
    notes: loan.notes ?? null,
    rateType: loan.rateType,
    insuranceAmount: decimalToNullableString(loan.insuranceAmount),
    prepaymentPenaltyPct: decimalToNullableString(loan.prepaymentPenaltyPct),
    disbursementDate: loan.disbursementDate
      ? isoDay(loan.disbursementDate)
      : null,
    isActive: loan.isActive,
  };
}

function updateLoanCommand(
  input: z.infer<typeof UPDATE_LOAN_INPUT>,
  changed: readonly LoanField[],
): UpdateLoanDto {
  const command: UpdateLoanDto = {};
  for (const field of changed) {
    const value = input[field];
    if (
      field === 'originalAmount' ||
      field === 'currentBalance' ||
      field === 'installmentAmount'
    ) {
      command[field] = toMoney(value as string).toNumber();
      continue;
    }
    if (field === 'insuranceAmount') {
      command.insuranceAmount =
        value === null ? null : toMoney(value as string).toNumber();
      continue;
    }
    command[field] = value as never;
  }
  return command;
}

export async function executeLoanUpdate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPDATE_LOAN_INPUT.parse(args);
  const current = await requireOwnedLoan({
    facade,
    userId,
    loanId: input.loanId,
  });
  const changed = changedLoanFields(input);
  const updated = await runFinanceMutation({
    notFoundCode: 'LOAN_NOT_FOUND',
    run: () =>
      facade.updateLoan(
        userId,
        input.loanId,
        updateLoanCommand(input, changed),
      ),
  });
  return {
    ...loanView(updated),
    changed: [...changed],
    previous: loanPreviousValues(current),
  };
}

export async function previewLoanUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = UPDATE_LOAN_INPUT.parse(args);
  const loan = await requireOwnedLoan({
    facade,
    userId: ctx.userId,
    loanId: input.loanId,
  });
  const changed = changedLoanFields(input);
  const detail =
    input.currentBalance !== undefined
      ? `Saldo ${moneyText(loan.currentBalance)} → ${input.currentBalance}`
      : null;
  return financePreview({
    summary:
      changed.length > 0
        ? `Se actualiza el préstamo ${loan.name ?? loan.lenderName}: ${changed.join(', ')}`
        : `Se revisa el préstamo ${loan.name ?? loan.lenderName} sin cambios`,
    total: 1,
    examples: [
      {
        label: loan.name ?? loan.lenderName,
        ...(detail ? { detail } : {}),
      },
    ],
    warnings: [],
  });
}

function storedLoanUpdate(input: AiActionUndoInput): {
  loanId: string;
  changed: LoanField[];
  previous: Record<string, unknown> | null;
} {
  const loanId = input.payload.loanId;
  const applied = input.appliedResult ?? input.payload;
  const changed = applied.changed;
  if (typeof loanId !== 'string' || !Array.isArray(changed)) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no loan changes',
      {},
    );
  }
  return {
    loanId,
    changed: changed.filter((field): field is LoanField =>
      LOAN_FIELDS.includes(field as LoanField),
    ),
    previous: asObject(applied.previous),
  };
}

type LoanMoneyField =
  'originalAmount' | 'currentBalance' | 'installmentAmount' | 'insuranceAmount';
type LoanRateField = 'interestRate' | 'prepaymentPenaltyPct';
type LoanDayField = 'nextDueDate' | 'disbursementDate';
type LoanPlainField = Exclude<
  LoanField,
  LoanMoneyField | LoanRateField | LoanDayField
>;

function isLoanMoneyField(field: LoanField): field is LoanMoneyField {
  return (
    field === 'originalAmount' ||
    field === 'currentBalance' ||
    field === 'installmentAmount' ||
    field === 'insuranceAmount'
  );
}

function isLoanRateField(field: LoanField): field is LoanRateField {
  return field === 'interestRate' || field === 'prepaymentPenaltyPct';
}

function isLoanDayField(field: LoanField): field is LoanDayField {
  return field === 'nextDueDate' || field === 'disbursementDate';
}

function loanMoneyFieldValue({
  loan,
  field,
}: {
  loan: LoanView;
  field: LoanMoneyField;
}): MoneyLike {
  switch (field) {
    case 'originalAmount':
      return loan.originalAmount;
    case 'currentBalance':
      return loan.currentBalance;
    case 'installmentAmount':
      return loan.installmentAmount;
    case 'insuranceAmount':
      return loan.insuranceAmount;
  }
}

function loanRateFieldValue({
  loan,
  field,
}: {
  loan: LoanView;
  field: LoanRateField;
}): MoneyLike {
  return field === 'interestRate'
    ? loan.interestRate
    : loan.prepaymentPenaltyPct;
}

function loanDayFieldValue({
  loan,
  field,
}: {
  loan: LoanView;
  field: LoanDayField;
}): string | null {
  if (field === 'nextDueDate') {
    return isoDay(loan.nextDueDate);
  }
  return loan.disbursementDate ? isoDay(loan.disbursementDate) : null;
}

function loanPlainFieldValue({
  loan,
  field,
}: {
  loan: LoanView;
  field: LoanPlainField;
}): string | boolean | number | null {
  const values = {
    name: loan.name ?? null,
    lenderName: loan.lenderName,
    institutionId: loan.institutionId ?? null,
    accountId: loan.accountId ?? null,
    currency: loan.currency,
    installmentFreq: loan.installmentFreq,
    totalInstallments: loan.totalInstallments,
    paidInstallments: loan.paidInstallments,
    notes: loan.notes ?? null,
    rateType: loan.rateType,
    isActive: loan.isActive,
  } satisfies Record<LoanPlainField, string | boolean | number | null>;
  return values[field];
}

function loanMoneyMatchesPayload({
  currentValue,
  expected,
}: {
  currentValue: MoneyLike;
  expected: unknown;
}): boolean {
  if (expected === null) {
    return currentValue === null || currentValue === undefined;
  }
  if (typeof expected !== 'string' || currentValue === null) {
    return false;
  }
  return toMoney(currentValue).equals(toMoney(expected));
}

function loanRateMatchesPayload({
  currentValue,
  expected,
}: {
  currentValue: MoneyLike;
  expected: unknown;
}): boolean {
  const currentText = decimalToNullableString(currentValue);
  if (expected === null) {
    return currentText === null;
  }
  if (currentText === null || typeof expected !== 'number') {
    return false;
  }
  return toMoney(currentText).equals(toMoney(String(expected)));
}

function loanMatchesPayload({
  loan,
  field,
  payload,
}: {
  loan: LoanView;
  field: LoanField;
  payload: JsonObject;
}): boolean {
  const expected = payload[field];
  if (isLoanMoneyField(field)) {
    return loanMoneyMatchesPayload({
      currentValue: loanMoneyFieldValue({ loan, field }),
      expected,
    });
  }
  if (isLoanRateField(field)) {
    return loanRateMatchesPayload({
      currentValue: loanRateFieldValue({ loan, field }),
      expected,
    });
  }
  if (isLoanDayField(field)) {
    return loanDayFieldValue({ loan, field }) === (expected ?? null);
  }
  return loanPlainFieldValue({ loan, field }) === expected;
}

export function loanUpdateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedLoanUpdate(input);
    const current = await findLoan({
      facade,
      userId: ctx.userId,
      loanId: stored.loanId,
    });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const untouched = stored.changed.every((field) =>
      loanMatchesPayload({ loan: current, field, payload: input.payload }),
    );
    return untouched ? null : 'UNDO_TARGET_CHANGED';
  };
}

function restoreLoanCommand(
  previous: Record<string, unknown>,
  changed: readonly LoanField[],
): UpdateLoanDto {
  const command: UpdateLoanDto = {};
  for (const field of changed) {
    const value = previous[field];
    if (field === 'disbursementDate' && value === null) {
      continue;
    }
    if (field === 'insuranceAmount') {
      command.insuranceAmount =
        value === null ? null : toMoney(value as string).toNumber();
      continue;
    }
    if (
      field === 'originalAmount' ||
      field === 'currentBalance' ||
      field === 'installmentAmount'
    ) {
      command[field] = toMoney(value as string).toNumber();
      continue;
    }
    if (field === 'interestRate' || field === 'prepaymentPenaltyPct') {
      command[field] = value === null ? null : Number(value);
      continue;
    }
    command[field] = value as never;
  }
  return command;
}

export function loanUpdateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedLoanUpdate(input);
    if (!stored.previous) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        'The stored action has no previous loan values',
        {},
      );
    }
    await runFinanceMutation({
      notFoundCode: 'LOAN_NOT_FOUND',
      run: () =>
        facade.updateLoan(
          ctx.userId,
          stored.loanId,
          restoreLoanCommand(stored.previous ?? {}, stored.changed),
        ),
    });
    return { loanId: stored.loanId, restored: [...stored.changed] };
  };
}

function createReceivableCommand(
  input: z.infer<typeof CREATE_RECEIVABLE_INPUT>,
): CreateReceivableDto {
  return {
    debtorName: input.debtorName,
    description: input.description,
    amount: toMoney(input.amount).toNumber(),
    ...(input.paidAmount !== undefined
      ? { paidAmount: toMoney(input.paidAmount).toNumber() }
      : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.currency ? { currency: input.currency } : {}),
    ...(input.dueDate ? { dueDate: input.dueDate } : {}),
  };
}

export async function executeReceivableCreate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = CREATE_RECEIVABLE_INPUT.parse(args);
  const created = await runFinanceMutation({
    notFoundCode: 'RECEIVABLE_NOT_FOUND',
    run: () => facade.createReceivable(userId, createReceivableCommand(input)),
  });
  return receivableView(created);
}

export function previewReceivableCreate({
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = CREATE_RECEIVABLE_INPUT.parse(args);
  return Promise.resolve(
    financePreview({
      summary: `Se crea el cobro de ${input.debtorName} por ${previewMoney(input.amount, input.currency ?? 'DOP')}`,
      total: 1,
      examples: [
        {
          label: input.debtorName,
          detail: input.description,
        },
      ],
      warnings: [],
    }),
  );
}

function createdReceivableId(input: AiActionUndoInput): string {
  const receivableId =
    input.appliedResult?.receivableId ?? input.payload.receivableId;
  if (typeof receivableId === 'string' && receivableId) {
    return receivableId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no receivableId',
    {},
  );
}

async function findReceivable({
  facade,
  userId,
  receivableId,
}: {
  facade: FinanceFacade;
  userId: string;
  receivableId: string;
}): Promise<ReceivableView | null> {
  return facade.getReceivable(userId, receivableId).catch((error: unknown) => {
    if (error instanceof NotFoundException) {
      return null;
    }
    throw error;
  });
}

export function receivableCreateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const receivable = await findReceivable({
      facade,
      userId: ctx.userId,
      receivableId: createdReceivableId(input),
    });
    return receivable ? null : 'UNDO_TARGET_MISSING';
  };
}

export function receivableCreateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const receivableId = createdReceivableId(input);
    await facade.deleteEntity(ctx.userId, {
      kind: 'receivable',
      id: receivableId,
    });
    return { receivableId, deleted: true };
  };
}

function changedReceivableFields(
  input: z.infer<typeof UPDATE_RECEIVABLE_INPUT>,
): ReceivableField[] {
  return RECEIVABLE_FIELDS.filter((field) => input[field] !== undefined);
}

function receivablePreviousValues(receivable: ReceivableView): JsonObject {
  return {
    debtorName: receivable.debtorName,
    description: receivable.description ?? null,
    amount: moneyText(receivable.amount),
    currency: receivable.currency,
    dueDate: receivable.dueDate ? isoDay(receivable.dueDate) : null,
    status: receivable.status,
  };
}

function updateReceivableCommand(
  input: z.infer<typeof UPDATE_RECEIVABLE_INPUT>,
  changed: readonly ReceivableField[],
): UpdateReceivableDto {
  const command: UpdateReceivableDto = {};
  for (const field of changed) {
    if (field === 'amount') {
      command.amount = toMoney(input.amount ?? '0').toNumber();
      continue;
    }
    command[field] = input[field] as never;
  }
  return command;
}

export async function executeReceivableUpdate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPDATE_RECEIVABLE_INPUT.parse(args);
  const current = await requireOwnedReceivable({
    facade,
    userId,
    receivableId: input.receivableId,
  });
  const changed = changedReceivableFields(input);
  const updated = await runFinanceMutation({
    notFoundCode: 'RECEIVABLE_NOT_FOUND',
    run: () =>
      facade.updateReceivable(
        userId,
        input.receivableId,
        updateReceivableCommand(input, changed),
      ),
  });
  return {
    ...receivableView(updated),
    changed: [...changed],
    previous: receivablePreviousValues(current),
  };
}

export async function previewReceivableUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = UPDATE_RECEIVABLE_INPUT.parse(args);
  const receivable = await requireOwnedReceivable({
    facade,
    userId: ctx.userId,
    receivableId: input.receivableId,
  });
  const changed = changedReceivableFields(input);
  const detail =
    input.amount !== undefined
      ? `Importe ${moneyText(receivable.amount)} → ${input.amount}`
      : null;
  return financePreview({
    summary:
      changed.length > 0
        ? `Se actualiza el cobro de ${receivable.debtorName}: ${changed.join(', ')}`
        : `Se revisa el cobro de ${receivable.debtorName} sin cambios`,
    total: 1,
    examples: [
      {
        label: receivable.debtorName,
        ...(detail ? { detail } : {}),
      },
    ],
    warnings: [],
  });
}

function storedReceivableUpdate(input: AiActionUndoInput): {
  receivableId: string;
  changed: ReceivableField[];
  previous: Record<string, unknown> | null;
} {
  const receivableId = input.payload.receivableId;
  const applied = input.appliedResult ?? input.payload;
  const changed = applied.changed;
  if (typeof receivableId !== 'string' || !Array.isArray(changed)) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no receivable changes',
      {},
    );
  }
  return {
    receivableId,
    changed: changed.filter((field): field is ReceivableField =>
      RECEIVABLE_FIELDS.includes(field as ReceivableField),
    ),
    previous: asObject(applied.previous),
  };
}

function receivableFieldValue({
  receivable,
  field,
}: {
  receivable: ReceivableView;
  field: ReceivableField;
}): string | null {
  if (field === 'amount') {
    return moneyText(receivable.amount);
  }
  if (field === 'dueDate') {
    return receivable.dueDate ? isoDay(receivable.dueDate) : null;
  }
  if (field === 'description') {
    return receivable.description ?? null;
  }
  return receivable[field];
}

export function receivableUpdateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedReceivableUpdate(input);
    const current = await findReceivable({
      facade,
      userId: ctx.userId,
      receivableId: stored.receivableId,
    });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asObject(input.appliedResult) ?? {};
    const untouched = stored.changed.every(
      (field) =>
        receivableFieldValue({ receivable: current, field }) === applied[field],
    );
    return untouched ? null : 'UNDO_TARGET_CHANGED';
  };
}

function restoreReceivableCommand(
  previous: Record<string, unknown>,
  changed: readonly ReceivableField[],
): UpdateReceivableDto {
  const command: UpdateReceivableDto = {};
  for (const field of changed) {
    const value = previous[field];
    if (field === 'dueDate' && value === null) {
      continue;
    }
    if (field === 'amount' && typeof value === 'string') {
      command.amount = toMoney(value).toNumber();
      continue;
    }
    command[field] = value as never;
  }
  return command;
}

export function receivableUpdateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedReceivableUpdate(input);
    if (!stored.previous) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        'The stored action has no previous receivable values',
        {},
      );
    }
    await runFinanceMutation({
      notFoundCode: 'RECEIVABLE_NOT_FOUND',
      run: () =>
        facade.updateReceivable(
          ctx.userId,
          stored.receivableId,
          restoreReceivableCommand(stored.previous ?? {}, stored.changed),
        ),
    });
    return {
      receivableId: stored.receivableId,
      restored: [...stored.changed],
    };
  };
}
