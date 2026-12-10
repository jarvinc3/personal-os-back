import type { EmailClassification } from '../email/email-classification.util';
import {
  BANK_EMAIL_EVALUATION_FIELDS,
  type BankEmailEvaluationField,
  type BankEmailExpected,
} from './bank-email-evaluation-case';

export type BankEmailEvaluationFieldResult = {
  field: BankEmailEvaluationField | 'transaction';
  expected: string | number | null;
  actual: string | number | null;
  match: boolean;
};

export type BankEmailEvaluationComparison = {
  classificationMatch: boolean;
  fieldResults: BankEmailEvaluationFieldResult[];
};

function sameString({
  expected,
  actual,
}: {
  expected: string | undefined;
  actual: unknown;
}): boolean {
  return (
    typeof actual === 'string' &&
    expected !== undefined &&
    normalizeText(actual) === normalizeText(expected)
  );
}

function normalizeText(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toUpperCase();
}

function sameAmount({
  expected,
  actual,
}: {
  expected: number | undefined;
  actual: unknown;
}): boolean {
  return (
    expected !== undefined &&
    typeof actual === 'number' &&
    Number(actual.toFixed(6)) === Number(expected.toFixed(6))
  );
}

function sameInstant({
  expected,
  actual,
}: {
  expected: string | undefined;
  actual: unknown;
}): boolean {
  if (expected === undefined || typeof actual !== 'string') {
    return false;
  }
  return Date.parse(actual) === Date.parse(expected);
}

function fieldMatches({
  field,
  expected,
  actual,
}: {
  field: BankEmailEvaluationField;
  expected: string | number | undefined;
  actual: unknown;
}): boolean {
  if (field === 'amount') {
    return sameAmount({ expected: expected as number, actual });
  }
  if (field === 'transactionDate') {
    return sameInstant({ expected: expected as string, actual });
  }
  return sameString({ expected: expected as string, actual });
}

function fieldValue(
  transaction: EmailClassification['transaction'],
  field: BankEmailEvaluationField,
): string | number | null {
  if (!transaction) {
    return null;
  }
  const value = transaction[field];
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

function routeSet(routes: readonly string[]): string {
  return JSON.stringify([...new Set(routes)].sort());
}

function classificationMatches({
  expected,
  actual,
}: {
  expected: BankEmailExpected;
  actual: EmailClassification | null;
}): boolean {
  if (!actual) {
    return false;
  }
  return (
    actual.relevance === expected.relevance &&
    actual.semanticType === expected.semanticType &&
    routeSet(actual.routes) === routeSet(expected.routes)
  );
}

/**
 * Compara la etiqueta esperada con la clasificación real. La transacción se
 * evalúa aparte: primero su presencia y luego cada campo declarado.
 */
export function compareBankEmailClassification({
  expected,
  actual,
}: {
  expected: BankEmailExpected;
  actual: EmailClassification | null;
}): BankEmailEvaluationComparison {
  const fieldResults: BankEmailEvaluationFieldResult[] = [];
  const expectedTransaction = expected.transaction;
  const actualTransaction = actual?.transaction;

  if (!expectedTransaction) {
    fieldResults.push({
      field: 'transaction',
      expected: 'none',
      actual: actualTransaction ? 'present' : 'none',
      match: !actualTransaction,
    });
  } else if (!actualTransaction) {
    fieldResults.push({
      field: 'transaction',
      expected: 'present',
      actual: 'none',
      match: false,
    });
  } else {
    fieldResults.push({
      field: 'transaction',
      expected: 'present',
      actual: 'present',
      match: true,
    });
  }

  if (expectedTransaction) {
    for (const field of BANK_EMAIL_EVALUATION_FIELDS) {
      const expectedValue = expectedTransaction[field];
      if (expectedValue === undefined) {
        continue;
      }
      const actualValue = fieldValue(actualTransaction, field);
      fieldResults.push({
        field,
        expected: expectedValue,
        actual: actualValue,
        match: fieldMatches({
          field,
          expected: expectedValue,
          actual: actualValue,
        }),
      });
    }
  }

  return {
    classificationMatch: classificationMatches({ expected, actual }),
    fieldResults,
  };
}
