import type { JsonObject } from '@personal-os/contracts';
import { isoDay } from '../shared/domain/local-day';
import { toMoney, type Decimal, type MoneyLike } from '../shared/domain/money';
import {
  asObject,
  dateTimeText,
  moneyText,
  nullableMoneyText,
} from './finance-ai-views';

/** Lo que la vista de una meta necesita de la fila ya mapeada por la fachada. */
export type SavingsGoalLike = {
  id: string;
  name: string;
  description: string | null;
  targetAmount: MoneyLike;
  currentAmount: MoneyLike;
  currency: string;
  targetDate: Date | null;
  accountId: string | null;
  mode: string;
  spendReducesProgress: boolean;
  isCompleted: boolean;
};

/** Lo que la vista de un préstamo necesita de la fila ya mapeada. */
export type LoanLike = {
  id: string;
  name: string | null;
  lenderName: string;
  currency: string;
  originalAmount: MoneyLike;
  currentBalance: MoneyLike;
  installmentAmount: MoneyLike;
  installmentFreq: string;
  totalInstallments: number;
  paidInstallments: number;
  nextDueDate: Date;
  interestRate: MoneyLike;
  accountId: string | null;
  account: { name: string } | null;
  institution: { name: string } | null;
};

export type LoanDetailLike = LoanLike & {
  institutionId?: string | null;
  rateType?: string;
  insuranceAmount?: MoneyLike;
  lateFeePolicy?: unknown;
  prepaymentPenaltyPct?: MoneyLike;
  disbursementDate?: Date | string | null;
  disbursementAccountId?: string | null;
  disbursementAccount?: { name: string } | null;
  notes?: string | null;
  isActive?: boolean;
  createdAt?: Date | string;
  updatedAt?: Date | string;
};

export type SavingsGoalDetailLike = SavingsGoalLike & {
  completedAt?: Date | string | null;
  createdAt?: Date | string;
  updatedAt?: Date | string;
};

export type SavingsGoalAllocationLike = {
  id: string;
  goalId: string;
  amount: MoneyLike;
  contributedAt: Date | string;
  accountId: string | null;
  destinationAccountId: string | null;
  transactionId: string | null;
  kind: string;
  transferGroupId: string | null;
  notes: string | null;
  createdAt?: Date | string;
};

export type LoanInstallmentLike = {
  id: string;
  installmentNo: number;
  dueDate: Date;
  amount: MoneyLike;
  principal: MoneyLike;
  interest: MoneyLike;
  insurance: MoneyLike;
  fees: MoneyLike;
  lateFee: MoneyLike;
  paidAmount: MoneyLike;
  status: string;
  paidAt: Date | null;
  transactionId: string | null;
};

export type ReceivableLike = {
  id: string;
  debtorName: string;
  description: string | null;
  amount: MoneyLike;
  paidAmount: MoneyLike;
  currency: string;
  dueDate: Date | null;
  status: string;
  creditBalance: MoneyLike;
  writtenOffAmount: MoneyLike;
  notes: string | null;
};

export type ReceivablePaymentLike = {
  id: string;
  receivableId: string;
  amount: MoneyLike;
  appliedAmount: MoneyLike;
  excessAmount: MoneyLike;
  excessHandling: string | null;
  paidAt: Date;
  accountId: string | null;
  transactionId: string | null;
  notes: string | null;
};

const NULLABLE_STRING: JsonObject = { type: ['string', 'null'] };

export const SAVINGS_GOAL_VIEW_PROPERTIES: Record<string, JsonObject> = {
  savingsGoalId: { type: 'string' },
  name: { type: 'string' },
  description: NULLABLE_STRING,
  targetAmount: { type: 'string' },
  currentAmount: { type: 'string' },
  remainingAmount: { type: 'string' },
  currency: { type: 'string' },
  targetDate: NULLABLE_STRING,
  accountId: NULLABLE_STRING,
  accountName: NULLABLE_STRING,
  mode: { type: 'string' },
  spendReducesProgress: { type: 'boolean' },
  isCompleted: { type: 'boolean' },
};

export const SAVINGS_GOAL_DETAIL_PROPERTIES: Record<string, JsonObject> = {
  ...SAVINGS_GOAL_VIEW_PROPERTIES,
  completedAt: NULLABLE_STRING,
  createdAt: NULLABLE_STRING,
  updatedAt: NULLABLE_STRING,
};

export const SAVINGS_GOAL_ALLOCATION_PROPERTIES: Record<string, JsonObject> = {
  allocationId: { type: 'string' },
  savingsGoalId: { type: 'string' },
  kind: { type: 'string' },
  amount: { type: 'string' },
  contributedAt: { type: 'string' },
  accountId: NULLABLE_STRING,
  destinationAccountId: NULLABLE_STRING,
  transactionId: NULLABLE_STRING,
  transferGroupId: NULLABLE_STRING,
  notes: NULLABLE_STRING,
  createdAt: NULLABLE_STRING,
};

export const LOAN_VIEW_PROPERTIES: Record<string, JsonObject> = {
  loanId: { type: 'string' },
  name: NULLABLE_STRING,
  lenderName: { type: 'string' },
  institutionName: NULLABLE_STRING,
  currency: { type: 'string' },
  originalAmount: { type: 'string' },
  currentBalance: { type: 'string' },
  installmentAmount: { type: 'string' },
  installmentFreq: { type: 'string' },
  totalInstallments: { type: 'number' },
  paidInstallments: { type: 'number' },
  remainingInstallments: { type: 'number' },
  nextDueDate: { type: 'string' },
  interestRate: NULLABLE_STRING,
  accountId: NULLABLE_STRING,
  accountName: NULLABLE_STRING,
};

export const LOAN_DETAIL_PROPERTIES: Record<string, JsonObject> = {
  ...LOAN_VIEW_PROPERTIES,
  institutionId: NULLABLE_STRING,
  rateType: { type: 'string' },
  insuranceAmount: NULLABLE_STRING,
  lateFeePolicy: { type: ['object', 'null'] },
  prepaymentPenaltyPct: NULLABLE_STRING,
  disbursementDate: NULLABLE_STRING,
  disbursementAccountId: NULLABLE_STRING,
  disbursementAccountName: NULLABLE_STRING,
  notes: NULLABLE_STRING,
  isActive: { type: 'boolean' },
  createdAt: NULLABLE_STRING,
  updatedAt: NULLABLE_STRING,
};

export const LOAN_INSTALLMENT_VIEW_PROPERTIES: Record<string, JsonObject> = {
  installmentId: { type: 'string' },
  installmentNo: { type: 'number' },
  dueDate: { type: 'string' },
  amount: { type: 'string' },
  principal: { type: 'string' },
  interest: { type: 'string' },
  insurance: { type: 'string' },
  fees: { type: 'string' },
  lateFee: { type: 'string' },
  paidAmount: { type: 'string' },
  status: { type: 'string' },
  paidAt: NULLABLE_STRING,
  transactionId: NULLABLE_STRING,
};

export const RECEIVABLE_VIEW_PROPERTIES: Record<string, JsonObject> = {
  receivableId: { type: 'string' },
  debtorName: { type: 'string' },
  description: NULLABLE_STRING,
  amount: { type: 'string' },
  paidAmount: { type: 'string' },
  outstanding: { type: 'string' },
  currency: { type: 'string' },
  dueDate: NULLABLE_STRING,
  status: { type: 'string' },
  creditBalance: { type: 'string' },
  writtenOffAmount: { type: 'string' },
  notes: NULLABLE_STRING,
};

export const RECEIVABLE_PAYMENT_VIEW_PROPERTIES: Record<string, JsonObject> = {
  paymentId: { type: 'string' },
  receivableId: { type: 'string' },
  amount: { type: 'string' },
  appliedAmount: { type: 'string' },
  excessAmount: { type: 'string' },
  excessHandling: NULLABLE_STRING,
  paidAt: { type: 'string' },
  accountId: NULLABLE_STRING,
  transactionId: NULLABLE_STRING,
  notes: NULLABLE_STRING,
};

export function viewSchema(properties: Record<string, JsonObject>): JsonObject {
  return {
    type: 'object',
    properties: { ...properties },
    required: Object.keys(properties),
    additionalProperties: false,
  };
}

/** Nombre de cada cuenta visible, para pintar una meta sin otra llamada. */
export function accountNameMap(
  accounts: readonly { id: string; name: string }[],
): Map<string, string> {
  return new Map(accounts.map((account) => [account.id, account.name]));
}

/** Un objeto con todas las claves de la vista, o el error de salida inválida. */
function requireView({
  value,
  properties,
  label,
}: {
  value: unknown;
  properties: Record<string, JsonObject>;
  label: string;
}): JsonObject {
  const view = asObject(value);
  if (!view) {
    throw new Error(`${label} is invalid`);
  }
  for (const key of Object.keys(properties)) {
    if (!(key in view)) {
      throw new Error(`${label} is missing ${key}`);
    }
  }
  return view;
}

export function savingsGoalView({
  goal,
  accountName,
}: {
  goal: SavingsGoalLike;
  accountName: string | null;
}): JsonObject {
  const remaining = toMoney(goal.targetAmount).minus(
    toMoney(goal.currentAmount),
  );
  return {
    savingsGoalId: goal.id,
    name: goal.name,
    description: goal.description,
    targetAmount: moneyText(goal.targetAmount),
    currentAmount: moneyText(goal.currentAmount),
    remainingAmount: moneyText(remaining.isNegative() ? 0 : remaining),
    currency: goal.currency,
    targetDate: goal.targetDate ? isoDay(goal.targetDate) : null,
    accountId: goal.accountId,
    accountName,
    mode: goal.mode,
    spendReducesProgress: goal.spendReducesProgress,
    isCompleted: goal.isCompleted,
  };
}

export function validateSavingsGoalView(value: unknown): JsonObject {
  return requireView({
    value,
    properties: SAVINGS_GOAL_VIEW_PROPERTIES,
    label: 'Finance savings goal view',
  });
}

export function savingsGoalDetailView({
  goal,
  accountName,
}: {
  goal: SavingsGoalDetailLike;
  accountName: string | null;
}): JsonObject {
  return {
    ...savingsGoalView({ goal, accountName }),
    completedAt: dateTimeText(goal.completedAt),
    createdAt: dateTimeText(goal.createdAt),
    updatedAt: dateTimeText(goal.updatedAt),
  };
}

export function validateSavingsGoalDetailView(value: unknown): JsonObject {
  return requireView({
    value,
    properties: SAVINGS_GOAL_DETAIL_PROPERTIES,
    label: 'Finance savings goal detail view',
  });
}

export function savingsGoalAllocationView(
  allocation: SavingsGoalAllocationLike,
): JsonObject {
  return {
    allocationId: allocation.id,
    savingsGoalId: allocation.goalId,
    kind: allocation.kind,
    amount: moneyText(allocation.amount),
    contributedAt: dateTimeText(allocation.contributedAt) ?? '',
    accountId: allocation.accountId,
    destinationAccountId: allocation.destinationAccountId,
    transactionId: allocation.transactionId,
    transferGroupId: allocation.transferGroupId,
    notes: allocation.notes,
    createdAt: dateTimeText(allocation.createdAt),
  };
}

export function validateSavingsGoalAllocationView(value: unknown): JsonObject {
  return requireView({
    value,
    properties: SAVINGS_GOAL_ALLOCATION_PROPERTIES,
    label: 'Finance savings goal allocation view',
  });
}

export function loanView(loan: LoanLike): JsonObject {
  return {
    loanId: loan.id,
    name: loan.name,
    lenderName: loan.lenderName,
    institutionName: loan.institution ? loan.institution.name : null,
    currency: loan.currency,
    originalAmount: moneyText(loan.originalAmount),
    currentBalance: moneyText(loan.currentBalance),
    installmentAmount: moneyText(loan.installmentAmount),
    installmentFreq: loan.installmentFreq,
    totalInstallments: loan.totalInstallments,
    paidInstallments: loan.paidInstallments,
    remainingInstallments: Math.max(
      0,
      loan.totalInstallments - loan.paidInstallments,
    ),
    nextDueDate: loan.nextDueDate.toISOString(),
    interestRate: loan.interestRate === null ? null : String(loan.interestRate),
    accountId: loan.accountId,
    accountName: loan.account ? loan.account.name : null,
  };
}

export function validateLoanView(value: unknown): JsonObject {
  return requireView({
    value,
    properties: LOAN_VIEW_PROPERTIES,
    label: 'Finance loan view',
  });
}

export function loanDetailView(loan: LoanDetailLike): JsonObject {
  return {
    ...loanView(loan),
    institutionId: loan.institutionId ?? null,
    rateType: loan.rateType ?? 'FIXED',
    insuranceAmount: nullableMoneyText(loan.insuranceAmount),
    lateFeePolicy: asObject(loan.lateFeePolicy),
    prepaymentPenaltyPct:
      loan.prepaymentPenaltyPct === null ||
      loan.prepaymentPenaltyPct === undefined
        ? null
        : loan.prepaymentPenaltyPct.toString(),
    disbursementDate: dateTimeText(loan.disbursementDate),
    disbursementAccountId: loan.disbursementAccountId ?? null,
    disbursementAccountName: loan.disbursementAccount?.name ?? null,
    notes: loan.notes ?? null,
    isActive: loan.isActive ?? true,
    createdAt: dateTimeText(loan.createdAt),
    updatedAt: dateTimeText(loan.updatedAt),
  };
}

export function validateLoanDetailView(value: unknown): JsonObject {
  return requireView({
    value,
    properties: LOAN_DETAIL_PROPERTIES,
    label: 'Finance loan detail view',
  });
}

export function installmentView(installment: LoanInstallmentLike): JsonObject {
  return {
    installmentId: installment.id,
    installmentNo: installment.installmentNo,
    dueDate: isoDay(installment.dueDate),
    amount: moneyText(installment.amount),
    principal: moneyText(installment.principal),
    interest: moneyText(installment.interest),
    insurance: moneyText(installment.insurance),
    fees: moneyText(installment.fees),
    lateFee: moneyText(installment.lateFee),
    paidAmount: moneyText(installment.paidAmount),
    status: installment.status,
    paidAt: installment.paidAt ? installment.paidAt.toISOString() : null,
    transactionId: installment.transactionId,
  };
}

export function validateInstallmentView(value: unknown): JsonObject {
  return requireView({
    value,
    properties: LOAN_INSTALLMENT_VIEW_PROPERTIES,
    label: 'Finance loan installment view',
  });
}

/** Lo pendiente de un cobro, sin bajar de cero. */
export function outstandingAmount({
  amount,
  paidAmount,
}: {
  amount: MoneyLike;
  paidAmount: MoneyLike;
}): Decimal {
  const outstanding = toMoney(amount).minus(toMoney(paidAmount));
  return outstanding.isNegative() ? toMoney(0) : outstanding;
}

export function receivableView(receivable: ReceivableLike): JsonObject {
  return {
    receivableId: receivable.id,
    debtorName: receivable.debtorName,
    description: receivable.description,
    amount: moneyText(receivable.amount),
    paidAmount: moneyText(receivable.paidAmount),
    outstanding: moneyText(outstandingAmount(receivable)),
    currency: receivable.currency,
    dueDate: receivable.dueDate ? isoDay(receivable.dueDate) : null,
    status: receivable.status,
    creditBalance: moneyText(receivable.creditBalance),
    writtenOffAmount: moneyText(receivable.writtenOffAmount),
    notes: receivable.notes,
  };
}

export function validateReceivableView(value: unknown): JsonObject {
  return requireView({
    value,
    properties: RECEIVABLE_VIEW_PROPERTIES,
    label: 'Finance receivable view',
  });
}

export function receivablePaymentView(
  payment: ReceivablePaymentLike,
): JsonObject {
  return {
    paymentId: payment.id,
    receivableId: payment.receivableId,
    amount: moneyText(payment.amount),
    appliedAmount: moneyText(payment.appliedAmount),
    excessAmount: moneyText(payment.excessAmount),
    excessHandling: payment.excessHandling,
    paidAt: payment.paidAt.toISOString(),
    accountId: payment.accountId,
    transactionId: payment.transactionId,
    notes: payment.notes,
  };
}

export function validateReceivablePaymentView(value: unknown): JsonObject {
  return requireView({
    value,
    properties: RECEIVABLE_PAYMENT_VIEW_PROPERTIES,
    label: 'Finance receivable payment view',
  });
}
