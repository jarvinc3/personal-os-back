import {
  SEMANTIC_ROUTES,
  SEMANTIC_TYPES,
  TRANSACTION_DIRECTIONS,
  TRANSACTION_MOVEMENT_CLASSES,
  TRANSACTION_SEMANTIC_TYPES,
} from '../evidence/human-verification.constants';
import type {
  SemanticRoute,
  SemanticType,
} from '../evidence/human-verification.constants';

export const BANK_EMAIL_EVALUATION_DATASET_VERSION = 'bank-emails-v1';

export const BANK_EMAIL_EVALUATION_BANKS = [
  'BHD',
  'POPULAR',
  'QIK',
  'SANTA_CRUZ',
  'APAP',
] as const;

export type BankEmailEvaluationBank =
  (typeof BANK_EMAIL_EVALUATION_BANKS)[number];

export type BankEmailMovementClass =
  (typeof TRANSACTION_MOVEMENT_CLASSES)[number];
export type BankEmailDirection = (typeof TRANSACTION_DIRECTIONS)[number];

export const BANK_EMAIL_EVALUATION_FIELDS = [
  'movementClass',
  'direction',
  'amount',
  'currency',
  'transactionDate',
  'merchant',
  'last4',
  'accountNumberLast4',
] as const;

export type BankEmailEvaluationField =
  (typeof BANK_EMAIL_EVALUATION_FIELDS)[number];

export type BankEmailTransactionExpectation = {
  movementClass?: BankEmailMovementClass;
  direction?: BankEmailDirection;
  amount?: number;
  currency?: string;
  transactionDate?: string;
  merchant?: string;
  last4?: string;
  accountNumberLast4?: string;
};

export type BankEmailExpected = {
  relevance: boolean;
  semanticType: SemanticType;
  routes: readonly SemanticRoute[];
  transaction?: BankEmailTransactionExpectation;
};

/**
 * Un correo del conjunto. `fixture` es relativo a la raíz del repo; si el
 * archivo trae un arreglo `emails`, `emailIndex` elige uno.
 */
export type BankEmailEvaluationCase = {
  id: string;
  bank: BankEmailEvaluationBank;
  fixture: string;
  emailIndex?: number;
  expected: BankEmailExpected;
};

export type BankEmailFixtureEmail = {
  from: string;
  subject: string;
  date: string;
  text: string;
};

/** El correo crudo que lee el ejecutor; el `expected` del fixture no se usa. */
export type BankEmailFixture = BankEmailFixtureEmail & {
  emails?: readonly BankEmailFixtureEmail[];
};

export const BANK_EMAIL_EVALUATION_SEMANTIC_TYPES = SEMANTIC_TYPES;
export const BANK_EMAIL_EVALUATION_ROUTES = SEMANTIC_ROUTES;
export const BANK_EMAIL_EVALUATION_TRANSACTION_TYPES =
  TRANSACTION_SEMANTIC_TYPES;

/**
 * Reglas del conjunto: ids únicos, banco conocido, etiquetas cerradas y un
 * movimiento solo en los tipos que lo admiten. No lee archivos.
 */
export function assertBankEmailEvaluationCases(
  cases: readonly BankEmailEvaluationCase[],
): void {
  const transactionTypes: readonly string[] = TRANSACTION_SEMANTIC_TYPES;
  const ids = new Set<string>();
  for (const evaluationCase of cases) {
    if (!evaluationCase.id || ids.has(evaluationCase.id)) {
      throw new Error(
        `Bank email evaluation has a duplicate id: ${evaluationCase.id}`,
      );
    }
    ids.add(evaluationCase.id);
    if (!BANK_EMAIL_EVALUATION_BANKS.includes(evaluationCase.bank)) {
      throw new Error(
        `Bank email evaluation has an unknown bank: ${evaluationCase.bank}`,
      );
    }
    if (!SEMANTIC_TYPES.includes(evaluationCase.expected.semanticType)) {
      throw new Error(
        `Bank email evaluation has an unknown semantic type: ${evaluationCase.expected.semanticType}`,
      );
    }
    for (const route of evaluationCase.expected.routes) {
      if (!SEMANTIC_ROUTES.includes(route)) {
        throw new Error(`Bank email evaluation has an unknown route: ${route}`);
      }
    }
    const isTransaction = evaluationCase.expected.transaction !== undefined;
    if (
      isTransaction &&
      !transactionTypes.includes(evaluationCase.expected.semanticType)
    ) {
      throw new Error(
        `Bank email evaluation puts a transaction on ${evaluationCase.expected.semanticType}`,
      );
    }
    if (
      !isTransaction &&
      transactionTypes.includes(evaluationCase.expected.semanticType)
    ) {
      throw new Error(
        `Bank email evaluation omits the transaction of ${evaluationCase.expected.semanticType}`,
      );
    }
    assertTransactionExpectation(evaluationCase);
  }
}

function assertTransactionExpectation(
  evaluationCase: BankEmailEvaluationCase,
): void {
  const transaction = evaluationCase.expected.transaction;
  if (!transaction) {
    return;
  }
  if (
    transaction.movementClass &&
    !TRANSACTION_MOVEMENT_CLASSES.includes(transaction.movementClass)
  ) {
    throw new Error(
      `Bank email evaluation has an unknown movement class: ${transaction.movementClass}`,
    );
  }
  if (
    transaction.direction &&
    !TRANSACTION_DIRECTIONS.includes(transaction.direction)
  ) {
    throw new Error(
      `Bank email evaluation has an unknown direction: ${transaction.direction}`,
    );
  }
  if (transaction.amount !== undefined && transaction.amount <= 0) {
    throw new Error(
      `Bank email evaluation has a non-positive amount in ${evaluationCase.id}`,
    );
  }
  if (
    transaction.currency !== undefined &&
    !/^[A-Z]{3}$/.test(transaction.currency)
  ) {
    throw new Error(
      `Bank email evaluation has an invalid currency in ${evaluationCase.id}`,
    );
  }
  if (
    transaction.transactionDate !== undefined &&
    Number.isNaN(Date.parse(transaction.transactionDate))
  ) {
    throw new Error(
      `Bank email evaluation has an invalid transaction date in ${evaluationCase.id}`,
    );
  }
  for (const last4 of [transaction.last4, transaction.accountNumberLast4]) {
    if (last4 !== undefined && !/^\d{4}$/.test(last4)) {
      throw new Error(
        `Bank email evaluation has an invalid last4 in ${evaluationCase.id}`,
      );
    }
  }
}
