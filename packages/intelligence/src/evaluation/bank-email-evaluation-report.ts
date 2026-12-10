import type { EmailClassification } from '../email/email-classification.util';
import type {
  BankEmailEvaluationBank,
  BankEmailExpected,
} from './bank-email-evaluation-case';
import type {
  BankEmailEvaluationComparison,
  BankEmailEvaluationFieldResult,
} from './bank-email-evaluation-matcher';

export type BankEmailEvaluationCaseOutcome = BankEmailEvaluationComparison & {
  id: string;
  bank: BankEmailEvaluationBank;
  expected: BankEmailExpected;
  actual: EmailClassification | null;
  error: string | null;
  provider: string | null;
  model: string | null;
  repaired: boolean;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  costUsd: number | null;
};

export type BankEmailEvaluationScore = {
  cases: number;
  classificationCorrect: number;
  classificationAccuracy: number | null;
  fieldsExpected: number;
  fieldsCorrect: number;
  fieldAccuracy: number | null;
  passedCases: number;
  failedCases: number;
  repaired: number;
};

export type BankEmailEvaluationFieldScore = {
  expected: number;
  correct: number;
  accuracy: number | null;
};

export type BankEmailEvaluationCost = {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  unknownPricing: boolean;
  latencyMs: number;
};

export type BankEmailEvaluationReport = {
  datasetVersion: string;
  generatedAt: string;
  task: string;
  requestedProvider: string | null;
  requestedModel: string | null;
  totals: BankEmailEvaluationScore;
  byBank: Readonly<Record<string, BankEmailEvaluationScore>>;
  bySemanticType: Readonly<Record<string, BankEmailEvaluationScore>>;
  byField: Readonly<Record<string, BankEmailEvaluationFieldScore>>;
  cost: BankEmailEvaluationCost;
  cases: readonly BankEmailEvaluationCaseOutcome[];
};

function ratio({ correct, total }: { correct: number; total: number }) {
  if (total === 0) {
    return null;
  }
  return Number((correct / total).toFixed(4));
}

function isPassed(outcome: BankEmailEvaluationCaseOutcome): boolean {
  return (
    outcome.error === null &&
    outcome.classificationMatch &&
    outcome.fieldResults.every((field) => field.match)
  );
}

export function scoreBankEmailCases(
  outcomes: readonly BankEmailEvaluationCaseOutcome[],
): BankEmailEvaluationScore {
  const classificationCorrect = outcomes.filter(
    (outcome) => outcome.classificationMatch,
  ).length;
  const fields = outcomes.flatMap((outcome) => outcome.fieldResults);
  const fieldsCorrect = fields.filter((field) => field.match).length;
  const passedCases = outcomes.filter(isPassed).length;
  return {
    cases: outcomes.length,
    classificationCorrect,
    classificationAccuracy: ratio({
      correct: classificationCorrect,
      total: outcomes.length,
    }),
    fieldsExpected: fields.length,
    fieldsCorrect,
    fieldAccuracy: ratio({ correct: fieldsCorrect, total: fields.length }),
    passedCases,
    failedCases: outcomes.length - passedCases,
    repaired: outcomes.filter((outcome) => outcome.repaired).length,
  };
}

function groupScores({
  outcomes,
  key,
}: {
  outcomes: readonly BankEmailEvaluationCaseOutcome[];
  key: (outcome: BankEmailEvaluationCaseOutcome) => string;
}): Readonly<Record<string, BankEmailEvaluationScore>> {
  const groups = new Map<string, BankEmailEvaluationCaseOutcome[]>();
  for (const outcome of outcomes) {
    const groupKey = key(outcome);
    groups.set(groupKey, [...(groups.get(groupKey) ?? []), outcome]);
  }
  const scored: Record<string, BankEmailEvaluationScore> = {};
  for (const groupKey of [...groups.keys()].sort()) {
    scored[groupKey] = scoreBankEmailCases(groups.get(groupKey) ?? []);
  }
  return scored;
}

function fieldScores(
  outcomes: readonly BankEmailEvaluationCaseOutcome[],
): Readonly<Record<string, BankEmailEvaluationFieldScore>> {
  const fields = new Map<string, BankEmailEvaluationFieldResult[]>();
  for (const outcome of outcomes) {
    for (const field of outcome.fieldResults) {
      fields.set(field.field, [...(fields.get(field.field) ?? []), field]);
    }
  }
  const scores: Record<string, BankEmailEvaluationFieldScore> = {};
  for (const field of [...fields.keys()].sort()) {
    const fieldResults = fields.get(field) ?? [];
    const correct = fieldResults.filter((entry) => entry.match).length;
    scores[field] = {
      expected: fieldResults.length,
      correct,
      accuracy: ratio({ correct, total: fieldResults.length }),
    };
  }
  return scores;
}

function totalCost(
  outcomes: readonly BankEmailEvaluationCaseOutcome[],
): BankEmailEvaluationCost {
  let inputTokens = 0;
  let outputTokens = 0;
  let costUsd = 0;
  let unknownPricing = false;
  let latencyMs = 0;
  for (const outcome of outcomes) {
    latencyMs += outcome.latencyMs;
    if (outcome.costUsd === null && outcome.inputTokens !== undefined) {
      unknownPricing = true;
    }
    costUsd += outcome.costUsd ?? 0;
    inputTokens += outcome.inputTokens ?? 0;
    outputTokens += outcome.outputTokens ?? 0;
  }
  return {
    calls: outcomes.filter((outcome) => outcome.actual !== null).length,
    inputTokens,
    outputTokens,
    costUsd: Number(costUsd.toFixed(6)),
    unknownPricing,
    latencyMs,
  };
}

export function buildBankEmailEvaluationReport({
  outcomes,
  datasetVersion,
  generatedAt,
  task,
  requestedProvider,
  requestedModel,
}: {
  outcomes: readonly BankEmailEvaluationCaseOutcome[];
  datasetVersion: string;
  generatedAt: string;
  task: string;
  requestedProvider: string | null;
  requestedModel: string | null;
}): BankEmailEvaluationReport {
  return {
    datasetVersion,
    generatedAt,
    task,
    requestedProvider,
    requestedModel,
    totals: scoreBankEmailCases(outcomes),
    byBank: groupScores({ outcomes, key: (outcome) => outcome.bank }),
    bySemanticType: groupScores({
      outcomes,
      key: (outcome) => outcome.expected.semanticType,
    }),
    byField: fieldScores(outcomes),
    cost: totalCost(outcomes),
    cases: outcomes,
  };
}
