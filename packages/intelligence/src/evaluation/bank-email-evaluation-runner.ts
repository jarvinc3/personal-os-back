import { Logger } from '@nestjs/common';
import type { InferenceCompletionPort } from '@personal-os/contracts';
import { setTimeout as delay } from 'node:timers/promises';
import { classifyEmailWithModel } from '../email/ai-email-classification-inference';
import type { EmailClassificationLimits } from '../email/email-classification-limits';
import type { ClassifiableMessage } from '../email/ai-email-classification.types';
import {
  EMAIL_MODEL_CONTENT_MAX_CHARS,
  emailModelExcerpt,
} from '../email/email-model-input';
import type { BankEmailEvaluationCase } from './bank-email-evaluation-case';
import { readBankEmailEvaluationFixture } from './bank-email-evaluation-fixture';
import {
  compareBankEmailClassification,
  type BankEmailEvaluationComparison,
} from './bank-email-evaluation-matcher';
import type { BankEmailEvaluationCaseOutcome } from './bank-email-evaluation-report';

const EVALUATION_USER_ID = 'bank-email-evaluation';

export type BankEmailEvaluationLimits = Pick<
  EmailClassificationLimits,
  'maxSenderChars' | 'maxSubjectChars'
>;

type BankEmailInference = Pick<InferenceCompletionPort, 'infer'>;

function classifiableMessage({
  evaluationCase,
  email,
}: {
  evaluationCase: BankEmailEvaluationCase;
  email: { from: string; subject: string; date: string; text: string };
}): ClassifiableMessage {
  const [, fromDomain = ''] = email.from.split('@');
  return {
    id: evaluationCase.id,
    receivedAt: new Date(email.date),
    fromAddress: email.from,
    fromDomain,
    subject: email.subject,
    templateFingerprint: null,
    processingStatus: 'INGESTED',
    content: { sanitizedBody: email.text },
  };
}

function errorMessage(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { message?: unknown }).message === 'string'
  ) {
    return (error as { message: string }).message.slice(0, 240);
  }
  return 'unknown error';
}

function outcomeFromComparison({
  evaluationCase,
  comparison,
  error,
}: {
  evaluationCase: BankEmailEvaluationCase;
  comparison: BankEmailEvaluationComparison;
  error: string | null;
}): BankEmailEvaluationCaseOutcome {
  return {
    id: evaluationCase.id,
    bank: evaluationCase.bank,
    expected: evaluationCase.expected,
    actual: null,
    classificationMatch: comparison.classificationMatch,
    fieldResults: comparison.fieldResults,
    error,
    provider: null,
    model: null,
    repaired: false,
    latencyMs: 0,
    costUsd: null,
  };
}

async function runBankEmailCase({
  evaluationCase,
  inference,
  limits,
  logger,
  root,
}: {
  evaluationCase: BankEmailEvaluationCase;
  inference: BankEmailInference;
  limits: BankEmailEvaluationLimits;
  logger: Logger;
  root: string;
}): Promise<BankEmailEvaluationCaseOutcome> {
  try {
    const email = readBankEmailEvaluationFixture({ evaluationCase, root });
    const message = classifiableMessage({ evaluationCase, email });
    const content = emailModelExcerpt({
      body: email.text,
      maxChars: EMAIL_MODEL_CONTENT_MAX_CHARS,
    });
    const inferred = await classifyEmailWithModel({
      inference,
      limits,
      logger,
      userId: EVALUATION_USER_ID,
      message,
      content,
      recordTelemetry: false,
    });
    const comparison = compareBankEmailClassification({
      expected: evaluationCase.expected,
      actual: inferred.inferred.value,
    });
    return {
      id: evaluationCase.id,
      bank: evaluationCase.bank,
      expected: evaluationCase.expected,
      actual: inferred.inferred.value,
      classificationMatch: comparison.classificationMatch,
      fieldResults: comparison.fieldResults,
      error: null,
      provider: inferred.inferred.provider,
      model: inferred.inferred.model,
      repaired: inferred.repaired,
      latencyMs: inferred.inferred.latencyMs,
      inputTokens: inferred.inferred.inputTokens ?? undefined,
      outputTokens: inferred.inferred.outputTokens ?? undefined,
      costUsd: inferred.inferred.costUsd,
    };
  } catch (error) {
    return outcomeFromComparison({
      evaluationCase,
      comparison: compareBankEmailClassification({
        expected: evaluationCase.expected,
        actual: null,
      }),
      error: errorMessage(error),
    });
  }
}

export async function runBankEmailEvaluation({
  cases,
  inference,
  limits,
  root = process.cwd(),
  pauseMs = 0,
  logger = new Logger('BankEmailEvaluation'),
  onCase,
}: {
  cases: readonly BankEmailEvaluationCase[];
  inference: BankEmailInference;
  limits: BankEmailEvaluationLimits;
  root?: string;
  pauseMs?: number;
  logger?: Logger;
  onCase?: (outcome: BankEmailEvaluationCaseOutcome) => void;
}): Promise<BankEmailEvaluationCaseOutcome[]> {
  const outcomes: BankEmailEvaluationCaseOutcome[] = [];
  for (const evaluationCase of cases) {
    const outcome = await runBankEmailCase({
      evaluationCase,
      inference,
      limits,
      logger,
      root,
    });
    outcomes.push(outcome);
    onCase?.(outcome);
    if (pauseMs > 0) {
      await delay(pauseMs);
    }
  }
  return outcomes;
}
