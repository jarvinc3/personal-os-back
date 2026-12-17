import { AiSignalReplaySelector } from './ai-signal-replay.selector';

const deadEvent = {
  id: 'outbox-1',
  eventId: 'ai.signal.routed:signal-1',
  aggregateId: 'signal-1',
  userId: 'user-1',
  createdAt: new Date('2026-11-05T10:00:00.000Z'),
  lastError: 'queue not configured',
};

function setup() {
  const queryRaw = jest.fn().mockResolvedValue([{ id: 'signal-1' }]);
  const signalFindMany = jest.fn().mockResolvedValue([
    {
      id: 'signal-1',
      userId: 'user-1',
      status: 'ROUTED',
      payload: { transaction: { amount: 12 } },
    },
  ]);
  const eventFindMany = jest.fn().mockResolvedValue([deadEvent]);
  const selector = new AiSignalReplaySelector({
    $queryRaw: queryRaw,
    aiSignal: { findMany: signalFindMany },
    domainEventOutbox: { findMany: eventFindMany },
  } as never);
  return { selector, queryRaw, signalFindMany, eventFindMany };
}

describe('AiSignalReplaySelector', () => {
  it('selects stuck ROUTED signals with DEAD ai.signal.routed events and groups them', async () => {
    const { selector, queryRaw, signalFindMany, eventFindMany } = setup();

    const candidates = await selector.findCandidates({
      dryRun: true,
      userId: 'user-1',
      from: new Date('2026-11-01T00:00:00.000Z'),
      to: new Date('2026-11-30T23:59:59.999Z'),
      limit: 20,
    });

    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(signalFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ['signal-1'] } } }),
    );
    expect(eventFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          eventName: 'ai.signal.routed',
          status: 'DEAD',
          aggregateId: { in: ['signal-1'] },
        },
      }),
    );
    expect(candidates).toEqual([
      {
        signal: {
          id: 'signal-1',
          userId: 'user-1',
          status: 'ROUTED',
          payload: { transaction: { amount: 12 } },
        },
        events: [deadEvent],
      },
    ]);
  });

  it('uses the explicit ids without the raw selection query', async () => {
    const { selector, queryRaw, signalFindMany, eventFindMany } = setup();

    const candidates = await selector.findCandidates({
      dryRun: false,
      userId: 'user-1',
      from: new Date('2026-11-01T00:00:00.000Z'),
      limit: 20,
      signalIds: ['signal-1', 'signal-1'],
    });

    expect(queryRaw).not.toHaveBeenCalled();
    expect(signalFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { in: ['signal-1'] },
          userId: 'user-1',
        }),
      }),
    );
    expect(candidates).toHaveLength(1);
    expect(candidates[0].events).toEqual([deadEvent]);
    expect(eventFindMany).toHaveBeenCalled();
  });

  it('returns no candidates without querying when the explicit list is empty', async () => {
    const { selector, signalFindMany, eventFindMany } = setup();

    await expect(
      selector.findCandidates({
        dryRun: false,
        limit: 20,
        signalIds: [],
      }),
    ).resolves.toEqual([]);
    expect(signalFindMany).not.toHaveBeenCalled();
    expect(eventFindMany).not.toHaveBeenCalled();
  });

  it('drops signals that stopped being ROUTED between the raw query and the load', async () => {
    const { selector, signalFindMany } = setup();
    signalFindMany.mockResolvedValue([
      {
        id: 'signal-1',
        userId: 'user-1',
        status: 'CONSUMED',
        payload: {},
      },
    ]);

    await expect(
      selector.findCandidates({
        dryRun: true,
        limit: 20,
      }),
    ).resolves.toEqual([]);
  });
});
