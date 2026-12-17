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

function setup({ row = routedRow }: { row?: RouterSignalRow } = {}) {
  const findFirst = jest.fn().mockResolvedValue(row);
  const consume = jest.fn().mockResolvedValue({
    outcome: 'APPLIED',
    domainReferences: [{ type: 'FinTransaction', id: 'tx-1' }],
  });
  const registry = {
    get: jest.fn().mockReturnValue({ domain: 'FINANCE', consume }),
  };
  const signals = { recordConsumerOutcome: jest.fn() };
  const proactive = {
    consider: jest.fn().mockResolvedValue({ outcome: 'IGNORED' }),
  };
  const router = new AiSignalRouter(
    { aiSignal: { findFirst } } as never,
    registry as never,
    signals as never,
    proactive as never,
  );
  return { router, findFirst, consume, registry, signals, proactive };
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
