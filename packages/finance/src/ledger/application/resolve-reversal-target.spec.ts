import {
  REVERSAL_CARD_ACCOUNT_WINDOW_MS,
  classifyReversalCandidates,
  evaluateReversalOriginal,
  type ReversalOriginal,
} from './resolve-reversal-target';

const original: ReversalOriginal = {
  id: 'transaction-1',
  status: 'CONFIRMED',
  type: 'DEBIT',
  transferGroupId: null,
  amount: 100,
  currency: 'DOP',
  accountId: 'account-1',
  cardId: null,
  categoryId: 'category-1',
};

const reversalCurrency = 'DOP';

describe('Reversal target', () => {
  it('reverses the whole purchase when the amount matches', () => {
    expect(
      evaluateReversalOriginal({
        original,
        reversalAmount: 100,
        reversalCurrency,
        step: 'REFERENCE',
      }),
    ).toEqual({ kind: 'full', step: 'REFERENCE', original });
  });

  it('links a partial reversal below the original amount', () => {
    expect(
      evaluateReversalOriginal({
        original,
        reversalAmount: 40,
        reversalCurrency,
        step: 'EMAIL',
      }),
    ).toEqual({ kind: 'partial', step: 'EMAIL', original });
  });

  it('sends a refund above the original to review', () => {
    expect(
      evaluateReversalOriginal({
        original,
        reversalAmount: 120,
        reversalCurrency,
        step: 'CANDIDATE',
      }),
    ).toMatchObject({ kind: 'review', reason: 'REVERSAL_EXCEEDS_ORIGINAL' });
  });

  it('does not compensate twice', () => {
    expect(
      evaluateReversalOriginal({
        original: { ...original, status: 'REVERSED' },
        reversalAmount: 100,
        reversalCurrency,
        step: 'REFERENCE',
      }),
    ).toMatchObject({ kind: 'already_reversed' });
  });

  it('reviews a reversed original that does not match the reversal', () => {
    expect(
      evaluateReversalOriginal({
        original: { ...original, status: 'REVERSED', currency: 'USD' },
        reversalAmount: 100,
        reversalCurrency,
        step: 'HUMAN',
      }),
    ).toMatchObject({
      kind: 'review',
      reason: 'REVERSAL_CURRENCY_MISMATCH',
    });

    expect(
      evaluateReversalOriginal({
        original: { ...original, status: 'REVERSED', type: 'CREDIT' },
        reversalAmount: 100,
        reversalCurrency,
        step: 'HUMAN',
      }),
    ).toMatchObject({
      kind: 'review',
      reason: 'REVERSAL_TARGET_NOT_SUPPORTED',
    });

    expect(
      evaluateReversalOriginal({
        original: { ...original, status: 'REVERSED' },
        reversalAmount: 150,
        reversalCurrency,
        step: 'HUMAN',
      }),
    ).toMatchObject({
      kind: 'review',
      reason: 'REVERSAL_EXCEEDS_ORIGINAL',
    });
  });

  it('reviews an original that is not confirmed', () => {
    expect(
      evaluateReversalOriginal({
        original: { ...original, status: 'PENDING' },
        reversalAmount: 100,
        reversalCurrency,
        step: 'REFERENCE',
      }),
    ).toMatchObject({
      kind: 'review',
      reason: 'REVERSAL_ORIGINAL_NOT_CONFIRMED',
    });
  });

  it('rejects a transfer leg or a card payment as the original', () => {
    expect(
      evaluateReversalOriginal({
        original: { ...original, type: 'CREDIT' },
        reversalAmount: 100,
        reversalCurrency,
        step: 'REFERENCE',
      }),
    ).toMatchObject({
      kind: 'review',
      reason: 'REVERSAL_TARGET_NOT_SUPPORTED',
    });
    expect(
      evaluateReversalOriginal({
        original: { ...original, transferGroupId: 'group-1' },
        reversalAmount: 100,
        reversalCurrency,
        step: 'REFERENCE',
      }),
    ).toMatchObject({
      kind: 'review',
      reason: 'REVERSAL_TARGET_NOT_SUPPORTED',
    });
    expect(
      evaluateReversalOriginal({
        original: { ...original, type: 'CARD_PAYMENT' },
        reversalAmount: 100,
        reversalCurrency,
        step: 'REFERENCE',
      }),
    ).toMatchObject({
      kind: 'review',
      reason: 'REVERSAL_TARGET_NOT_SUPPORTED',
    });
  });

  it('reviews a currency mismatch on the reference and email steps', () => {
    for (const step of ['REFERENCE', 'EMAIL'] as const) {
      expect(
        evaluateReversalOriginal({
          original,
          reversalAmount: 100,
          reversalCurrency: 'USD',
          step,
        }),
      ).toMatchObject({
        kind: 'review',
        reason: 'REVERSAL_CURRENCY_MISMATCH',
        step,
        candidateIds: ['transaction-1'],
      });
    }
  });

  it('reviews zero candidates and ambiguous candidates', () => {
    expect(
      classifyReversalCandidates({
        candidates: [],
        reversalAmount: 100,
        reversalCurrency,
        step: 'CANDIDATE',
      }),
    ).toMatchObject({
      kind: 'review',
      reason: 'REVERSAL_ORIGINAL_NOT_FOUND',
    });
    expect(
      classifyReversalCandidates({
        candidates: [original, { ...original, id: 'transaction-2' }],
        reversalAmount: 100,
        reversalCurrency,
        step: 'CANDIDATE',
      }),
    ).toMatchObject({
      kind: 'review',
      reason: 'REVERSAL_ORIGINAL_AMBIGUOUS',
      candidateIds: ['transaction-1', 'transaction-2'],
    });
  });

  it('uses the reference reason when no original matches the reference', () => {
    expect(
      classifyReversalCandidates({
        candidates: [],
        reversalAmount: 100,
        reversalCurrency,
        step: 'REFERENCE',
        notFoundReason: 'REVERSAL_REFERENCE_NOT_FOUND',
      }),
    ).toMatchObject({
      kind: 'review',
      reason: 'REVERSAL_REFERENCE_NOT_FOUND',
    });
  });

  it('links the only valid candidate', () => {
    expect(
      classifyReversalCandidates({
        candidates: [original],
        reversalAmount: 100,
        reversalCurrency,
        step: 'CANDIDATE',
      }),
    ).toEqual({ kind: 'full', step: 'CANDIDATE', original });
  });
});

describe('Card account reversal window', () => {
  it('keeps three days back from the reversal', () => {
    expect(REVERSAL_CARD_ACCOUNT_WINDOW_MS).toBe(259_200_000);
  });
});
