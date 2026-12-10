import { Logger } from '@nestjs/common';
import {
  StructuredInferenceOutputError,
  type InferenceCompletionPort,
  type StructuredInference,
  type StructuredInferenceRequest,
} from '@personal-os/contracts';
import { BANK_EMAIL_EVALUATION_CASES } from './bank-email-evaluation-dataset';
import { runBankEmailEvaluation } from './bank-email-evaluation-runner';

const caseToRun = BANK_EMAIL_EVALUATION_CASES[0];

const classification = {
  relevance: true,
  semanticType: 'FIN_TRANSACTION',
  routes: ['FINANCE'],
  confidence: 0.9,
  transaction: {
    kind: 'TRANSACTION',
    movementClass: 'PURCHASE',
    direction: 'DEBIT',
    amount: 59.99,
    currency: 'USD',
    transactionDate: '2026-11-08T08:05:00.000Z',
    merchant: 'COMERCIO DE PRUEBA',
    last4: '1111',
  },
};

function fakeInference(
  infer: (request: StructuredInferenceRequest<unknown>) => unknown,
): InferenceCompletionPort {
  return {
    complete: (): Promise<never> => Promise.reject(new Error('not used')),
    infer: async <T>(
      request: StructuredInferenceRequest<T>,
    ): Promise<StructuredInference<T>> => {
      const value = (await infer(request)) as T;
      return {
        value,
        provider: 'Groq',
        model: 'fake-model',
        latencyMs: 5,
        fallbackCount: 0,
        inputTokens: 20,
        outputTokens: 10,
        costUsd: 0.000001,
      };
    },
  };
}

function successfulInference(): InferenceCompletionPort {
  return fakeInference((request) => request.validate(classification));
}

const limits = { maxSenderChars: 254, maxSubjectChars: 300 };

describe('runBankEmailEvaluation', () => {
  it('classifies a fixture with the production prompt and reports the fields', async () => {
    const outcomes = await runBankEmailEvaluation({
      cases: [caseToRun],
      inference: successfulInference(),
      limits,
      pauseMs: 0,
    });

    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]).toMatchObject({
      id: caseToRun.id,
      bank: 'BHD',
      classificationMatch: true,
      error: null,
      provider: 'Groq',
      model: 'fake-model',
      repaired: false,
    });
    expect(outcomes[0].fieldResults.every((field) => field.match)).toBe(true);
  });

  it('marks the case as repaired when the first output is rejected', async () => {
    let calls = 0;
    const inference = fakeInference((request) => {
      calls += 1;
      if (calls === 1) {
        throw new StructuredInferenceOutputError(
          'Groq',
          'fake-model',
          1,
          'INVALID_JSON',
        );
      }
      return request.validate(classification);
    });

    const outcomes = await runBankEmailEvaluation({
      cases: [caseToRun],
      inference,
      limits,
      pauseMs: 0,
      logger: new Logger('test'),
    });

    expect(calls).toBe(2);
    expect(outcomes[0]).toMatchObject({
      repaired: true,
      classificationMatch: true,
      error: null,
    });
  });

  it('keeps the case in the report when the provider fails', async () => {
    const outcomes = await runBankEmailEvaluation({
      cases: [caseToRun],
      inference: fakeInference(() =>
        Promise.reject(new Error('provider down')),
      ),
      limits,
      pauseMs: 0,
    });

    expect(outcomes[0]).toMatchObject({
      actual: null,
      classificationMatch: false,
      error: 'provider down',
    });
    expect(outcomes[0].fieldResults.length).toBeGreaterThan(0);
  });

  it('reports a missing fixture without aborting the run', async () => {
    const outcomes = await runBankEmailEvaluation({
      cases: [{ ...caseToRun, fixture: 'missing/fixture.json' }],
      inference: successfulInference(),
      limits,
      pauseMs: 0,
    });

    expect(outcomes[0].error).toContain('ENOENT');
    expect(outcomes[0].actual).toBeNull();
  });

  it('asks the gateway not to write telemetry', async () => {
    // El gateway falso de estas pruebas no tiene Prisma; si el ejecutor pidiera
    // telemetría, el test fallaría al intentar escribir.
    const inference = successfulInference();
    const infer = jest.spyOn(inference, 'infer');
    await runBankEmailEvaluation({
      cases: [caseToRun],
      inference,
      limits,
      pauseMs: 0,
    });

    expect(infer).toHaveBeenCalledWith(
      expect.objectContaining({
        recordTelemetry: false,
        userId: 'bank-email-evaluation',
      }),
    );
  });
});
