import { Logger } from '@nestjs/common';
import { AiSignalRouter } from './ai-signal-router';

type RouterSignalRow = {
  id: string;
  userId: string;
  type: string;
  domain: string;
  sourceType: string;
  sourceId: string;
  payload: unknown;
  occurredAt: Date;
  status: string;
};

const routedRow: RouterSignalRow = {
  id: 'signal-1',
  userId: 'user-1',
  type: 'FINANCE.TRANSACTION_DETECTED',
  domain: 'FINANCE',
  sourceType: 'EMAIL_MESSAGE',
  sourceId: 'email-1',
  payload: { transaction: { amount: 12 } },
  occurredAt: new Date('2026-11-02T10:00:00.000Z'),
  status: 'ROUTED',
};

function setup({
  row = routedRow,
  outcome = 'APPLIED',
  proposals,
}: {
  row?: RouterSignalRow;
  outcome?: 'APPLIED' | 'REVIEW_REQUIRED' | 'REJECTED';
  proposals?: { discoverForMessage: jest.Mock };
} = {}) {
  const findFirst = jest.fn().mockResolvedValue(row);
  const consume = jest.fn().mockResolvedValue({
    outcome,
    domainReferences: [{ type: 'FinTransaction', id: 'tx-1' }],
    ...(outcome === 'REVIEW_REQUIRED' ? { reason: 'NO_LEDGER_TARGET' } : {}),
  });
  const registry = {
    get: jest.fn().mockReturnValue({ domain: 'FINANCE', consume }),
  };
  const signals = { recordConsumerOutcome: jest.fn() };
  const proactive = {
    consider: jest.fn().mockResolvedValue({ outcome: 'IGNORED' }),
  };
  const productProposals = proposals ?? {
    discoverForMessage: jest.fn().mockResolvedValue({}),
  };
  const router = new AiSignalRouter(
    { aiSignal: { findFirst } } as never,
    registry as never,
    signals as never,
    proactive as never,
    productProposals as never,
  );
  return {
    router,
    findFirst,
    consume,
    registry,
    signals,
    proactive,
    productProposals,
  };
}

describe('AiSignalRouter', () => {
  it('delivers a routed signal using stored user and source fields', async () => {
    const { router, consume, signals, proactive } = setup();

    const route = await router.route({
      signalId: 'signal-1',
      userId: 'user-1',
    });

    expect(consume).toHaveBeenCalledWith(
      expect.objectContaining({
        signalId: 'signal-1',
        userId: 'user-1',
        sourceType: 'EMAIL_MESSAGE',
        sourceId: 'email-1',
      }),
    );
    expect(signals.recordConsumerOutcome).toHaveBeenCalledWith(
      'user-1',
      'signal-1',
      expect.objectContaining({ outcome: 'APPLIED' }),
    );
    expect(proactive.consider).toHaveBeenCalledWith({
      userId: 'user-1',
      signalId: 'signal-1',
    });
    expect(route).toEqual({
      routed: true,
      outcome: 'APPLIED',
      reason: null,
      domainReferences: [{ type: 'FinTransaction', id: 'tx-1' }],
    });
  });

  it('does not reprocess a signal outside ROUTED state', async () => {
    const { router, consume, signals, proactive } = setup({
      row: { ...routedRow, status: 'CONSUMED' },
    });

    const route = await router.route({
      signalId: 'signal-1',
      userId: 'user-1',
    });

    expect(route).toEqual({ routed: false });
    expect(consume).not.toHaveBeenCalled();
    expect(signals.recordConsumerOutcome).not.toHaveBeenCalled();
    expect(proactive.consider).not.toHaveBeenCalled();
  });

  it('detects product proposals for the reviewed email of the signal', async () => {
    const { router, productProposals, proactive } = setup({
      outcome: 'REVIEW_REQUIRED',
      row: {
        ...routedRow,
        payload: {
          transaction: {
            movementClass: 'ATM_WITHDRAWAL',
            last4: '5089',
          },
        },
      },
    });

    const route = await router.route({
      signalId: 'signal-1',
      userId: 'user-1',
    });

    expect(productProposals.discoverForMessage).toHaveBeenCalledWith(
      'user-1',
      'email-1',
    );
    expect(proactive.consider).toHaveBeenCalled();
    expect(route).toMatchObject({
      routed: true,
      outcome: 'REVIEW_REQUIRED',
      reason: 'NO_LEDGER_TARGET',
    });
  });

  it('keeps routing when product proposal detection fails', async () => {
    const proposals = {
      discoverForMessage: jest
        .fn()
        .mockRejectedValue(new Error('proposal down')),
    };
    const { router, signals, proactive } = setup({
      outcome: 'REVIEW_REQUIRED',
      proposals,
    });
    const loggerWarn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    const route = await router.route({
      signalId: 'signal-1',
      userId: 'user-1',
    });

    expect(signals.recordConsumerOutcome).toHaveBeenCalled();
    expect(proactive.consider).toHaveBeenCalled();
    expect(route).toMatchObject({
      routed: true,
      outcome: 'REVIEW_REQUIRED',
    });
    expect(loggerWarn).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        sourceId: 'email-1',
        error: 'proposal down',
      }),
      'Email product proposal detection failed after signal routing',
    );
    loggerWarn.mockRestore();
  });

  it('does not detect proposals when Finance applied the transaction', async () => {
    const { router, productProposals } = setup({ outcome: 'APPLIED' });

    await router.route({ signalId: 'signal-1', userId: 'user-1' });

    expect(productProposals.discoverForMessage).not.toHaveBeenCalled();
  });

  it('keeps the consumption result when the proactive suggestion fails', async () => {
    const { router, signals, proactive } = setup();
    proactive.consider.mockRejectedValue(new Error('proactive down'));
    const loggerWarn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    const route = await router.route({
      signalId: 'signal-1',
      userId: 'user-1',
    });

    expect(signals.recordConsumerOutcome).toHaveBeenCalled();
    expect(route).toMatchObject({ routed: true, outcome: 'APPLIED' });
    expect(loggerWarn).toHaveBeenCalledWith(
      expect.objectContaining({
        signalId: 'signal-1',
        userId: 'user-1',
        error: 'proactive down',
      }),
      'Proactive suggestion failed after signal routing',
    );
    loggerWarn.mockRestore();
  });
});
