import type { EmailClassification } from '../email/email-classification.util';
import type { BankEmailExpected } from './bank-email-evaluation-case';
import type { BankEmailEvaluationFieldResult } from './bank-email-evaluation-matcher';
import {
  buildBankEmailEvaluationReport,
  scoreBankEmailCases,
  type BankEmailEvaluationCaseOutcome,
} from './bank-email-evaluation-report';

const purchase: BankEmailExpected = {
  relevance: true,
  semanticType: 'FIN_TRANSACTION',
  routes: ['FINANCE'],
  transaction: {
    movementClass: 'PURCHASE',
    direction: 'DEBIT',
    amount: 100,
    currency: 'DOP',
  },
};

const classification: EmailClassification = {
  relevance: true,
  semanticType: 'FIN_TRANSACTION',
  routes: ['FINANCE'],
  confidence: 0.9,
  transaction: {
    movementClass: 'PURCHASE',
    direction: 'DEBIT',
    amount: 100,
    currency: 'DOP',
  },
};

const field = (
  name: BankEmailEvaluationFieldResult['field'],
  match: boolean,
): BankEmailEvaluationFieldResult => ({
  field: name,
  expected: 'expected',
  actual: match ? 'expected' : 'obtained',
  match,
});

function outcome({
  id,
  bank,
  match = true,
  fields = [field('transaction', true)],
  repaired = false,
  costUsd = 0.000001,
}: {
  id: string;
  bank: 'BHD' | 'POPULAR' | 'QIK';
  match?: boolean;
  fields?: BankEmailEvaluationFieldResult[];
  repaired?: boolean;
  costUsd?: number;
}): BankEmailEvaluationCaseOutcome {
  return {
    id,
    bank,
    expected: purchase,
    actual: classification,
    classificationMatch: match,
    fieldResults: fields,
    error: null,
    provider: 'Groq',
    model: 'fake-model',
    repaired,
    latencyMs: 10,
    inputTokens: 20,
    outputTokens: 10,
    costUsd,
  };
}

describe('scoreBankEmailCases', () => {
  it('counts classification, fields and complete cases', () => {
    const score = scoreBankEmailCases([
      outcome({ id: 'ok', bank: 'BHD' }),
      outcome({
        id: 'bad-field',
        bank: 'BHD',
        fields: [field('transaction', true), field('amount', false)],
      }),
      outcome({
        id: 'bad-type',
        bank: 'POPULAR',
        match: false,
        fields: [],
      }),
    ]);

    expect(score).toMatchObject({
      cases: 3,
      classificationCorrect: 2,
      classificationAccuracy: 0.6667,
      fieldsExpected: 3,
      fieldsCorrect: 2,
      fieldAccuracy: 0.6667,
      passedCases: 1,
      failedCases: 2,
    });
  });
});

describe('buildBankEmailEvaluationReport', () => {
  it('separates the accuracy by bank, semantic type and field', () => {
    const report = buildBankEmailEvaluationReport({
      outcomes: [
        outcome({ id: 'bhd-ok', bank: 'BHD' }),
        outcome({
          id: 'bhd-fail',
          bank: 'BHD',
          match: false,
          fields: [field('transaction', true), field('amount', false)],
        }),
        outcome({ id: 'popular-ok', bank: 'POPULAR', repaired: true }),
      ],
      datasetVersion: 'bank-emails-v1',
      generatedAt: '2026-12-10T00:00:00.000Z',
      task: 'EMAIL_CLASSIFICATION',
      requestedProvider: 'groq',
      requestedModel: 'fake-model',
    });

    expect(report.totals.cases).toBe(3);
    expect(report.totals.passedCases).toBe(2);
    expect(report.byBank.BHD).toMatchObject({
      cases: 2,
      classificationCorrect: 1,
      passedCases: 1,
    });
    expect(report.byBank.POPULAR).toMatchObject({
      cases: 1,
      classificationCorrect: 1,
      passedCases: 1,
    });
    expect(report.bySemanticType.FIN_TRANSACTION.cases).toBe(3);
    expect(report.byField.amount).toMatchObject({
      expected: 1,
      correct: 0,
      accuracy: 0,
    });
    expect(report.byField.transaction).toMatchObject({
      expected: 3,
      correct: 3,
      accuracy: 1,
    });
    expect(report.totals.repaired).toBe(1);
    expect(report.cost.costUsd).toBe(0.000003);
  });
});
