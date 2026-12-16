import {
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { isoDay } from '../shared/domain/local-day';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import {
  READ_CURSOR_INPUT,
  READ_LIMIT_INPUT,
  readPageQuery,
} from './finance-ai-pagination';
import { requireOwnedLoan } from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';
import {
  LOAN_DETAIL_PROPERTIES,
  LOAN_INSTALLMENT_VIEW_PROPERTIES,
  LOAN_VIEW_PROPERTIES,
  installmentView,
  loanDetailView,
  loanView,
  validateInstallmentView,
  validateLoanDetailView,
  validateLoanView,
  viewSchema,
} from './finance-planning-views';

const DEFAULT_PAGE = 20;
const MAX_PAGE = 50;
const DEFAULT_SCHEDULE_PAGE = 24;
const MAX_SCHEDULE_PAGE = 60;
const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const PREPAYMENT_MODES = ['REDUCE_TERM', 'REDUCE_INSTALLMENT'] as const;

const LIST_INPUT = z
  .object({
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE)
      .describe('Préstamos que quieres ver como máximo.')
      .optional(),
  })
  .strict();

const SCHEDULE_INPUT = z
  .object({
    loanId: z
      .string()
      .uuid()
      .describe('Id de un préstamo que devolvió finance_loan_list.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_SCHEDULE_PAGE)
      .describe('Cuotas que quieres ver como máximo, desde la primera.')
      .optional(),
  })
  .strict();

const GET_INPUT = z
  .object({
    loanId: z
      .string()
      .uuid()
      .describe('Id de un préstamo que devolvió finance_loan_list.'),
  })
  .strict();

const INSTALLMENTS_INPUT = z
  .object({
    loanId: z
      .string()
      .uuid()
      .describe('Id de un préstamo que devolvió finance_loan_list.'),
    limit: READ_LIMIT_INPUT,
    cursor: READ_CURSOR_INPUT,
  })
  .strict();

const PREVIEW_INPUT = z
  .object({
    loanId: z
      .string()
      .uuid()
      .describe('Id de un préstamo que devolvió finance_loan_list.'),
    amount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Capital a prepagar, con dos decimales y mayor que cero.'),
    mode: z
      .enum(PREPAYMENT_MODES)
      .describe(
        'REDUCE_TERM acorta el plazo; REDUCE_INSTALLMENT baja la cuota.',
      ),
  })
  .strict()
  .refine(
    (value) => toMoney(value.amount).greaterThan(0),
    'El importe debe ser mayor que cero',
  );

const PREVIEW_PROPERTIES: Record<string, JsonObject> = {
  loanId: { type: 'string' },
  currency: { type: 'string' },
  amount: { type: 'string' },
  mode: { type: 'string' },
  newBalance: { type: 'string' },
  totalInstallments: { type: 'number' },
  installmentAmount: { type: 'string' },
  interestRemaining: { type: 'string' },
  newEndDate: { type: 'string' },
};

export function loanListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_loan_list',
    moduleSlug: 'finance',
    title: 'Listar los préstamos',
    version: 1,
    description:
      'Devuelve los préstamos activos del usuario con su saldo, su cuota, cuántas cuotas lleva pagadas y la próxima fecha de pago. Úsala antes de pagar una cuota o prepagar capital.',
    input: financeActionInput(LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        items: { type: 'array', items: viewSchema(LOAN_VIEW_PROPERTIES) },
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
        throw new Error('Finance loan list output is invalid');
      }
      output.items.forEach(validateLoanView);
      return output as JsonObject;
    },
  });
}

export function loanGetDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_loan_get',
    moduleSlug: 'finance',
    title: 'Ver el detalle de un préstamo',
    version: 1,
    description:
      'Devuelve un préstamo propio con su saldo, su cuota, cuántas cuotas lleva pagadas, la próxima fecha, la tasa, el seguro, la penalidad de prepago y su cuenta e institución. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(GET_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...LOAN_DETAIL_PROPERTIES },
      required: Object.keys(LOAN_DETAIL_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput: validateLoanDetailView,
  });
}

export function loanInstallmentsDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_loan_installments',
    moduleSlug: 'finance',
    title: 'Ver las cuotas de un préstamo',
    version: 1,
    description:
      'Devuelve una página de las cuotas de un préstamo propio, más antiguas primero, con vencimiento, capital, interés, seguro, cargos y estado. Úsala para responder cómo va un préstamo; el plan completo con tope está en finance_loan_schedule. Un id ajeno o inexistente responde como no encontrado.',
    input: financeActionInput(INSTALLMENTS_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        loanId: { type: 'string' },
        currency: { type: 'string' },
        totalInstallments: { type: 'number' },
        paidInstallments: { type: 'number' },
        installments: {
          type: 'array',
          items: viewSchema(LOAN_INSTALLMENT_VIEW_PROPERTIES),
        },
        nextCursor: { type: ['string', 'null'] },
        hasMore: { type: 'boolean' },
      },
      required: [
        'loanId',
        'currency',
        'totalInstallments',
        'paidInstallments',
        'installments',
        'nextCursor',
        'hasMore',
      ],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.loanId !== 'string' ||
        !Array.isArray(output.installments)
      ) {
        throw new Error('Finance loan installments output is invalid');
      }
      output.installments.forEach(validateInstallmentView);
      return output;
    },
  });
}

export function loanScheduleDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_loan_schedule',
    moduleSlug: 'finance',
    title: 'Ver el plan de cuotas de un préstamo',
    version: 1,
    description:
      'Devuelve las cuotas de un préstamo propio, de la primera a la última, con vencimiento, capital, interés y estado. Úsala para responder cómo va el préstamo y cuál es la próxima cuota. Un id ajeno responde como no encontrado.',
    input: financeActionInput(SCHEDULE_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        loanId: { type: 'string' },
        currency: { type: 'string' },
        totalInstallments: { type: 'number' },
        paidInstallments: { type: 'number' },
        installments: {
          type: 'array',
          items: viewSchema(LOAN_INSTALLMENT_VIEW_PROPERTIES),
        },
        hasMore: { type: 'boolean' },
      },
      required: [
        'loanId',
        'currency',
        'totalInstallments',
        'paidInstallments',
        'installments',
        'hasMore',
      ],
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.installments)) {
        throw new Error('Finance loan schedule output is invalid');
      }
      output.installments.forEach(validateInstallmentView);
      return output;
    },
  });
}

export function loanPrepaymentPreviewDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_loan_prepayment_preview',
    moduleSlug: 'finance',
    title: 'Ver la vista previa de un prepago',
    version: 1,
    description:
      'Calcula, sin aplicar nada, el efecto de prepagar capital de un préstamo: saldo nuevo, cuotas totales, cuota nueva, interés restante y fecha de fin. Úsala primero, copia sus números en finance_loan_prepay y muéstraselos al usuario antes de confirmar.',
    input: financeActionInput(PREVIEW_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...PREVIEW_PROPERTIES },
      required: Object.keys(PREVIEW_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.loanId !== 'string' ||
        typeof output.newBalance !== 'string' ||
        typeof output.installmentAmount !== 'string'
      ) {
        throw new Error('Finance loan prepayment preview is invalid');
      }
      return output;
    },
  });
}

export async function executeLoanList({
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
  const loans = await facade.listLoans(userId);
  return {
    items: loans.slice(0, pageSize).map((loan) => loanView(loan)),
    hasMore: loans.length > pageSize,
  };
}

export async function executeLoanGet({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { loanId } = GET_INPUT.parse(args);
  const loan = await requireOwnedLoan({ facade, userId, loanId });
  return loanDetailView(loan);
}

type LoanInstallmentsRow = Awaited<ReturnType<FinanceFacade['getLoan']>>;
type LoanInstallmentsPage = Awaited<
  ReturnType<FinanceFacade['listLoanInstallmentsPage']>
>;

export async function executeLoanInstallments({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = INSTALLMENTS_INPUT.parse(args);
  const loan = await requireOwnedLoan({
    facade,
    userId,
    loanId: input.loanId,
  });
  const page = await facade.listLoanInstallmentsPage(
    userId,
    input.loanId,
    readPageQuery(input),
  );
  return loanInstallmentsPageView({ loanId: input.loanId, loan, page });
}

function loanInstallmentsPageView({
  loanId,
  loan,
  page,
}: {
  loanId: string;
  loan: LoanInstallmentsRow;
  page: LoanInstallmentsPage;
}): JsonObject {
  return {
    loanId,
    currency: loan.currency,
    totalInstallments: loan.totalInstallments,
    paidInstallments: loan.paidInstallments,
    installments: page.items.map(installmentView),
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  };
}

export async function executeLoanSchedule({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { loanId, limit } = SCHEDULE_INPUT.parse(args);
  const pageSize = limit ?? DEFAULT_SCHEDULE_PAGE;
  const loan = await requireOwnedLoan({ facade, userId, loanId });
  const schedule = await facade.getLoanSchedule(userId, loanId);
  return {
    loanId,
    currency: loan.currency,
    totalInstallments: loan.totalInstallments,
    paidInstallments: loan.paidInstallments,
    installments: schedule
      .slice(0, pageSize)
      .map((installment) => installmentView(installment)),
    hasMore: schedule.length > pageSize,
  };
}

export async function executeLoanPrepaymentPreview({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = PREVIEW_INPUT.parse(args);
  const loan = await requireOwnedLoan({
    facade,
    userId,
    loanId: input.loanId,
  });
  const preview = await facade.previewLoanPrepayment(
    userId,
    input.loanId,
    toMoney(input.amount).toNumber(),
    input.mode,
  );
  return {
    loanId: input.loanId,
    currency: loan.currency,
    amount: moneyText(input.amount),
    mode: input.mode,
    newBalance: moneyText(preview.newBalance),
    totalInstallments: preview.totalInstallments,
    installmentAmount: moneyText(preview.installmentAmount),
    interestRemaining: moneyText(preview.interestRemaining),
    newEndDate: isoDay(preview.newEndDate),
  };
}
