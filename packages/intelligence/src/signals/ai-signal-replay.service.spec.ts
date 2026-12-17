import { BadRequestException, Logger } from '@nestjs/common';
import { AiSignalReplayService } from './ai-signal-replay.service';
import type {
  AiSignalReplayItem,
  ReplayCandidate,
} from './ai-signal-replay.types';

const deadEvent = {
  id: 'outbox-1',
  eventId: 'ai.signal.routed:signal-1',
  aggregateId: 'signal-1',
  userId: 'user-1',
  createdAt: new Date('2026-11-05T10:00:00.000Z'),
  lastError: 'AI signal routing queue is not configured',
};

function candidate(
  overrides: Partial<ReplayCandidate['signal']> = {},
): ReplayCandidate {
  return {
    signal: {
      id: 'signal-1',
      userId: 'user-1',
      status: 'ROUTED',
      payload: { transaction: { amount: 12 } },
      ...overrides,
    },
    events: [deadEvent],
  };
}

function setup({
  candidates = [candidate()],
  routeResults = [
    {
      routed: true,
      outcome: 'APPLIED',
      reason: null,
      domainReferences: [{ type: 'FinTransaction', id: 'tx-1' }],
    },
  ],
}: {
  candidates?: ReplayCandidate[];
  routeResults?: unknown[];
} = {}) {
  const findCandidates = jest.fn().mockResolvedValue(candidates);
  const route = jest.fn();
  for (const routeResult of routeResults) {
    route.mockResolvedValueOnce(routeResult);
  }
  const updateMany = jest.fn().mockResolvedValue({ count: 1 });
  const service = new AiSignalReplayService(
    { domainEventOutbox: { updateMany } } as never,
    { findCandidates } as never,
    { route } as never,
  );
  return { service, findCandidates, route, updateMany };
}

function summaryOf(item: AiSignalReplayItem): Partial<AiSignalReplayItem> {
  return {
    signalId: item.signalId,
    status: item.status,
    outcome: item.outcome,
    reason: item.reason,
    transactionId: item.transactionId,
  };
}

describe('AiSignalReplayService', () => {
  it('dry-run counts dead events and routed signals without writing', async () => {
    const { service, findCandidates, route, updateMany } = setup();

    const replay = await service.replay({ userId: 'user-1' });

    expect(replay).toMatchObject({
      dryRun: true,
      filters: { userId: 'user-1', from: null, to: null, limit: 20 },
      counts: {
        events: 1,
        signals: 1,
        imported: 0,
        duplicate: 0,
        reviewRequired: 0,
        skipped: 0,
        errors: 0,
      },
    });
    expect(replay.results).toEqual([
      expect.objectContaining({
        signalId: 'signal-1',
        status: 'CANDIDATE',
        eventId: deadEvent.eventId,
      }),
    ]);
    expect(findCandidates).toHaveBeenCalledWith(
      expect.objectContaining({ dryRun: true, userId: 'user-1', limit: 20 }),
    );
    expect(route).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('imports a routed signal, closes its dead event and reports the transaction', async () => {
    const { service, findCandidates, route, updateMany } = setup();

    const replay = await service.replay({
      dryRun: false,
      userId: 'user-1',
      from: '2026-11-01T00:00:00.000Z',
      to: '2026-11-30T23:59:59.999Z',
      limit: 5,
    });

    expect(findCandidates).toHaveBeenCalledWith({
      dryRun: false,
      userId: 'user-1',
      from: new Date('2026-11-01T00:00:00.000Z'),
      to: new Date('2026-11-30T23:59:59.999Z'),
      limit: 5,
    });
    expect(route).toHaveBeenCalledWith({
      signalId: 'signal-1',
      userId: 'user-1',
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: { in: [deadEvent.id] },
        eventName: 'ai.signal.routed',
        status: 'DEAD',
      },
      data: expect.objectContaining({
        status: 'COMPLETED',
        lastError: null,
        claimedAt: null,
      }),
    });
    expect(replay.counts).toMatchObject({
      events: 1,
      signals: 1,
      imported: 1,
      duplicate: 0,
      reviewRequired: 0,
      skipped: 0,
      errors: 0,
    });
    expect(summaryOf(replay.results[0])).toEqual({
      signalId: 'signal-1',
      status: 'IMPORTED',
      outcome: 'APPLIED',
      reason: null,
      transactionId: 'tx-1',
    });
  });

  it.each([
    [
      'ALREADY_APPLIED',
      'DUPLICATE',
      'duplicate',
      { type: 'FinTransaction', id: 'tx-existing' },
    ],
    ['REVIEW_REQUIRED', 'REVIEW_REQUIRED', 'reviewRequired', undefined],
    ['REJECTED', 'SKIPPED', 'skipped', undefined],
  ] as const)(
    'maps %s to %s without creating a new transaction',
    async (outcome, expectedStatus, countKey, reference) => {
      const { service } = setup({
        routeResults: [
          {
            routed: true,
            outcome,
            reason: outcome === 'REVIEW_REQUIRED' ? 'NO_LEDGER_TARGET' : 'X',
            domainReferences: reference ? [reference] : [],
          },
        ],
      });

      const replay = await service.replay({ dryRun: false });

      expect(replay.results[0]).toMatchObject({
        status: expectedStatus,
        outcome,
        transactionId: reference?.id ?? null,
      });
      expect(replay.counts).toMatchObject({
        imported: 0,
        duplicate: 0,
        reviewRequired: 0,
        skipped: 0,
        errors: 0,
        [countKey]: 1,
      });
    },
  );

  it('keeps a non-retryable review as REVIEW_REQUIRED and logs no movement', async () => {
    const { service, route } = setup({
      routeResults: [
        {
          routed: true,
          outcome: 'REVIEW_REQUIRED',
          reason: 'REVERSAL_ORIGINAL_AMBIGUOUS',
          domainReferences: [],
        },
      ],
    });

    const replay = await service.replay({ dryRun: false });

    expect(route).toHaveBeenCalledTimes(1);
    expect(replay.results[0]).toMatchObject({
      status: 'REVIEW_REQUIRED',
      reason: 'REVERSAL_ORIGINAL_AMBIGUOUS',
      transactionId: null,
    });
    expect(replay.counts.imported).toBe(0);
    expect(replay.counts.reviewRequired).toBe(1);
  });

  it('reports an already consumed signal as duplicate when replayed by explicit ids', async () => {
    const consumed = candidate({
      status: 'CONSUMED',
      payload: {
        consumption: {
          outcome: 'APPLIED',
          domainReferences: [{ type: 'FinTransaction', id: 'tx-1' }],
        },
      },
    });
    const { service, route, updateMany } = setup({ candidates: [consumed] });

    const replay = await service.replay({
      dryRun: false,
      signalIds: ['signal-1'],
    });

    expect(route).not.toHaveBeenCalled();
    expect(updateMany).toHaveBeenCalled();
    expect(replay.results[0]).toMatchObject({
      status: 'DUPLICATE',
      outcome: 'APPLIED',
      reason: 'SIGNAL_ALREADY_CONSUMED',
      transactionId: 'tx-1',
    });
    expect(replay.counts.duplicate).toBe(1);
  });

  it('reports non-routable statuses as skipped without calling the router', async () => {
    const failed = candidate({ status: 'FAILED' });
    const { service, route, updateMany } = setup({ candidates: [failed] });

    const replay = await service.replay({
      dryRun: false,
      signalIds: ['signal-1'],
    });

    expect(route).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
    expect(replay.results[0]).toMatchObject({
      status: 'SKIPPED',
      reason: 'SIGNAL_NOT_ROUTED',
    });
    expect(replay.counts.skipped).toBe(1);
  });

  it('keeps processing the batch when one signal fails and leaves its dead event intact', async () => {
    const secondEvent = {
      ...deadEvent,
      id: 'outbox-2',
      eventId: 'ai.signal.routed:signal-2',
      aggregateId: 'signal-2',
    };
    const first = candidate();
    const second: ReplayCandidate = {
      signal: { ...candidate().signal, id: 'signal-2' },
      events: [secondEvent],
    };
    const { service, route, updateMany } = setup({
      candidates: [first, second],
      routeResults: [
        new Error('consumer exploded'),
        {
          routed: true,
          outcome: 'APPLIED',
          reason: null,
          domainReferences: [{ type: 'FinTransaction', id: 'tx-2' }],
        },
      ],
    });
    route.mockReset();
    route
      .mockRejectedValueOnce(new Error('consumer exploded'))
      .mockResolvedValueOnce({
        routed: true,
        outcome: 'APPLIED',
        reason: null,
        domainReferences: [{ type: 'FinTransaction', id: 'tx-2' }],
      });
    const loggerWarn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    const replay = await service.replay({ dryRun: false });

    expect(replay.results).toHaveLength(2);
    expect(replay.results[0]).toMatchObject({
      status: 'ERROR',
      error: 'consumer exploded',
    });
    expect(replay.results[1]).toMatchObject({
      status: 'IMPORTED',
      transactionId: 'tx-2',
    });
    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { in: [secondEvent.id] } }),
      }),
    );
    expect(replay.counts).toMatchObject({ errors: 1, imported: 1 });
    expect(loggerWarn).toHaveBeenCalled();
    loggerWarn.mockRestore();
  });

  it('reports duplicate on a second explicit replay of signals already imported by the first', async () => {
    const firstRun = candidate();
    const secondRun = candidate({
      status: 'CONSUMED',
      payload: {
        consumption: {
          outcome: 'APPLIED',
          domainReferences: [{ type: 'FinTransaction', id: 'tx-1' }],
        },
      },
    });
    const { service, findCandidates, route } = setup({
      candidates: [firstRun],
    });
    findCandidates
      .mockResolvedValueOnce([firstRun])
      .mockResolvedValueOnce([secondRun]);

    const first = await service.replay({
      dryRun: false,
      signalIds: ['signal-1'],
    });
    const second = await service.replay({
      dryRun: false,
      signalIds: ['signal-1'],
    });

    expect(first.counts.imported).toBe(1);
    expect(second.counts.duplicate).toBe(1);
    expect(second.counts.imported).toBe(0);
    expect(route).toHaveBeenCalledTimes(1);
  });

  it('rejects an inverted date range before querying candidates', async () => {
    const { service, findCandidates } = setup();

    await expect(
      service.replay({
        from: '2026-11-30T00:00:00.000Z',
        to: '2026-11-01T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(findCandidates).not.toHaveBeenCalled();
  });
});
