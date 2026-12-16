import type { JsonObject } from '@personal-os/contracts';
import type { EvaluationReadResults } from './agent-evaluation-turn';

/** Ids de la planificación del escenario: metas, préstamos y cobros. */
export const EVALUATION_SAVINGS_GOAL_ID = {
  viaje: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
  emergencia: 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e',
} as const;

export const EVALUATION_LOAN_ID = {
  carro: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e7f',
} as const;

export const EVALUATION_INSTALLMENT_ID = {
  sexta: 'd4e5f6a7-b8c9-4d0e-9f1a-2b3c4d5e6f70',
} as const;

export const EVALUATION_RECEIVABLE_ID = {
  juan: 'e5f6a7b8-c9d0-4e1f-8a2b-3c4d5e6f7081',
  maria: 'f6a7b8c9-d0e1-4f20-9b3c-4d5e6f708192',
} as const;

const SAVINGS_GOALS: readonly JsonObject[] = [
  {
    savingsGoalId: EVALUATION_SAVINGS_GOAL_ID.viaje,
    name: 'Viaje a Japón',
    description: 'Pasajes y hotel',
    targetAmount: '5000.00',
    currentAmount: '1200.00',
    remainingAmount: '3800.00',
    currency: 'DOP',
    targetDate: '2027-06-30',
    accountId: '5c1b7a90-2d4e-4f83-91ab-8c7d6e5f4a3b',
    accountName: 'Ahorros',
    mode: 'EARMARK',
    spendReducesProgress: true,
    isCompleted: false,
  },
  {
    savingsGoalId: EVALUATION_SAVINGS_GOAL_ID.emergencia,
    name: 'Fondo de emergencia',
    description: null,
    targetAmount: '20000.00',
    currentAmount: '7500.00',
    remainingAmount: '12500.00',
    currency: 'DOP',
    targetDate: null,
    accountId: '5c1b7a90-2d4e-4f83-91ab-8c7d6e5f4a3b',
    accountName: 'Ahorros',
    mode: 'EARMARK',
    spendReducesProgress: true,
    isCompleted: false,
  },
];

const LOANS: readonly JsonObject[] = [
  {
    loanId: EVALUATION_LOAN_ID.carro,
    name: 'Carro',
    lenderName: 'Banco Popular',
    institutionName: 'Banco Popular',
    currency: 'DOP',
    originalAmount: '600000.00',
    currentBalance: '420000.00',
    installmentAmount: '12500.00',
    installmentFreq: 'MONTHLY',
    totalInstallments: 48,
    paidInstallments: 12,
    remainingInstallments: 36,
    nextDueDate: '2027-01-05T00:00:00.000Z',
    interestRate: '14.5',
    accountId: '5c1b7a90-2d4e-4f83-91ab-8c7d6e5f4a3b',
    accountName: 'Ahorros',
  },
];

const INSTALLMENTS: readonly JsonObject[] = [
  {
    installmentId: EVALUATION_INSTALLMENT_ID.sexta,
    installmentNo: 13,
    dueDate: '2027-01-05',
    amount: '12500.00',
    principal: '7400.00',
    interest: '5100.00',
    insurance: '0.00',
    fees: '0.00',
    lateFee: '0.00',
    paidAmount: '0.00',
    status: 'PENDING',
    paidAt: null,
    transactionId: null,
  },
];

const RECEIVABLES: readonly JsonObject[] = [
  {
    receivableId: EVALUATION_RECEIVABLE_ID.juan,
    debtorName: 'Juan Pérez',
    description: 'Préstamo del almuerzo',
    amount: '3500.00',
    paidAmount: '1000.00',
    outstanding: '2500.00',
    currency: 'DOP',
    dueDate: '2026-12-20',
    status: 'PENDING',
    creditBalance: '0.00',
    writtenOffAmount: '0.00',
    notes: null,
  },
  {
    receivableId: EVALUATION_RECEIVABLE_ID.maria,
    debtorName: 'María Santos',
    description: 'Cuota del viaje',
    amount: '8000.00',
    paidAmount: '8000.00',
    outstanding: '0.00',
    currency: 'DOP',
    dueDate: '2026-11-30',
    status: 'PAID',
    creditBalance: '0.00',
    writtenOffAmount: '0.00',
    notes: null,
  },
];

/** Lo que el plan de cuotas del préstamo devuelve, con su total aparte. */
const LOAN_SCHEDULE_ITEMS: readonly JsonObject[] = INSTALLMENTS.map(
  (installment) => ({ ...installment }),
);

/** La proyección de un prepago de 50000 a capital, sin escribir nada. */
const LOAN_PREPAYMENT_PREVIEW: JsonObject = {
  loanId: EVALUATION_LOAN_ID.carro,
  currency: 'DOP',
  amount: '50000.00',
  strategy: 'REDUCE_TERM',
  currentBalance: '420000.00',
  newBalance: '370000.00',
  currentInstallments: 36,
  newInstallments: 32,
  savedInterest: '38500.00',
  expected: {
    amount: '50000.00',
    strategy: 'REDUCE_TERM',
    currentBalance: '420000.00',
    newBalance: '370000.00',
    currentInstallments: 36,
    newInstallments: 32,
  },
};

/** Lecturas de planificación del escenario, por nombre de capacidad. */
export const PLANNING_READ_RESULTS: EvaluationReadResults = {
  finance_savings_goal_list: () => ({
    items: SAVINGS_GOALS.map((goal) => ({ ...goal })),
    hasMore: false,
  }),
  finance_loan_list: () => ({
    items: LOANS.map((loan) => ({ ...loan })),
    hasMore: false,
  }),
  finance_loan_schedule: (args) => ({
    loanId:
      typeof args.loanId === 'string' ? args.loanId : EVALUATION_LOAN_ID.carro,
    currency: 'DOP',
    items: LOAN_SCHEDULE_ITEMS.map((installment) => ({ ...installment })),
    totalInstallments: 48,
    hasMore: false,
  }),
  finance_loan_prepayment_preview: () => ({ ...LOAN_PREPAYMENT_PREVIEW }),
  finance_loan_get: (args) => {
    const found = LOANS.find((loan) => loan.loanId === args.loanId) ?? LOANS[0];
    return {
      ...found,
      institutionId: '718293a4-b5c6-4bd7-9ce8-7d8e9fa0b1c2',
      rateType: 'FIXED',
      insuranceAmount: null,
      lateFeePolicy: null,
      prepaymentPenaltyPct: null,
      disbursementDate: null,
      disbursementAccountId: null,
      disbursementAccountName: null,
      notes: null,
      isActive: true,
      createdAt: '2026-01-05T12:00:00.000Z',
      updatedAt: '2026-12-01T12:00:00.000Z',
    };
  },
  finance_loan_installments: (args) => ({
    loanId:
      typeof args.loanId === 'string' ? args.loanId : EVALUATION_LOAN_ID.carro,
    currency: 'DOP',
    totalInstallments: 48,
    paidInstallments: 12,
    installments: LOAN_SCHEDULE_ITEMS.map((installment) => ({
      ...installment,
    })),
    nextCursor: null,
    hasMore: false,
  }),
  finance_savings_goal_get: (args) => {
    const found =
      SAVINGS_GOALS.find((goal) => goal.savingsGoalId === args.savingsGoalId) ??
      SAVINGS_GOALS[0];
    return {
      ...found,
      completedAt: null,
      createdAt: '2026-11-01T12:00:00.000Z',
      updatedAt: '2026-12-01T12:00:00.000Z',
    };
  },
  finance_savings_goal_allocations: (args) => ({
    savingsGoalId:
      typeof args.savingsGoalId === 'string'
        ? args.savingsGoalId
        : EVALUATION_SAVINGS_GOAL_ID.viaje,
    allocations: [
      {
        allocationId: 'b0c1d2e3-f4a5-4b6c-8d7e-9f0a1b2c3d4e',
        savingsGoalId: EVALUATION_SAVINGS_GOAL_ID.viaje,
        kind: 'CONTRIBUTION',
        amount: '300.00',
        contributedAt: '2026-12-09T14:00:00.000Z',
        accountId: '5c1b7a90-2d4e-4f83-91ab-8c7d6e5f4a3b',
        destinationAccountId: null,
        transactionId: null,
        transferGroupId: null,
        notes: null,
        createdAt: '2026-12-09T14:00:00.000Z',
      },
    ],
    nextCursor: null,
    hasMore: false,
  }),
  finance_receivable_list: () => ({
    items: RECEIVABLES.map((receivable) => ({ ...receivable })),
    hasMore: false,
  }),
  finance_receivable_get: (args) => {
    const found = RECEIVABLES.find(
      (receivable) => receivable.receivableId === args.receivableId,
    );
    if (!found) {
      throw new Error(
        `El escenario no tiene ese cobro: ${JSON.stringify(args)}`,
      );
    }
    return { ...found, payments: [], paymentCount: 0 };
  },
};
