import { Logger } from '@nestjs/common';
import { OutboxRelay } from './outbox-relay';

type OutboxWrite = {
  where: Record<string, unknown>;
  data: Record<string, unknown>;
};

function lastWrite(updateMany: jest.Mock): OutboxWrite {
  return updateMany.mock.calls.at(-1)?.[0] as OutboxWrite;
}

function writes(updateMany: jest.Mock): OutboxWrite[] {
  return updateMany.mock.calls.map((call) => call[0] as OutboxWrite);
}

describe('OutboxRelay', () => {
  const row = {
    id: '1',
    eventId: 'evt-1',
    eventName: 'finance.transaction.confirmed',
    userId: 'user-1',
    aggregateType: 'FinTransaction',
    aggregateId: 'tx-1',
    payload: { amount: 10, eventId: 'forged', userId: 'other' },
    attempts: 0,
    status: 'PENDING',
    claimedAt: null,
  };

  function setup(attempts = 0) {
    const findFirst = jest
      .fn()
      .mockResolvedValueOnce({ ...row, attempts })
      .mockResolvedValue(null);
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const updateManyAndReturn = jest.fn().mockResolvedValue([]);
    const emitAsync = jest.fn().mockResolvedValue([]);
    const relay = new OutboxRelay(
      {
        domainEventOutbox: { findFirst, updateMany, updateManyAndReturn },
      } as never,
      { emitAsync } as never,
    );
    return { relay, findFirst, updateMany, updateManyAndReturn, emitAsync };
  }

  it('claims with a lease and acknowledges only its own attempt', async () => {
    const { relay, updateMany, emitAsync } = setup();
    await expect(relay.processBatch()).resolves.toBe(1);
    expect(emitAsync).toHaveBeenCalledWith(
      row.eventName,
      expect.objectContaining({ eventId: 'evt-1', userId: 'user-1' }),
    );
    const acknowledgement = lastWrite(updateMany);
    expect(acknowledgement.where).toMatchObject({
      id: '1',
      status: 'PROCESSING',
      attempts: 1,
    });
    expect(acknowledgement.where.claimedAt).toBeInstanceOf(Date);
    expect(acknowledgement.data).toMatchObject({
      status: 'COMPLETED',
      lastError: null,
      claimedAt: null,
    });
    expect(acknowledgement.data.processedAt).toBeInstanceOf(Date);
  });

  it('retries a rejected delivery with backoff and releases its lease', async () => {
    const { relay, updateMany, emitAsync } = setup();
    emitAsync.mockRejectedValue(new Error('consumer failed'));
    await relay.processBatch();
    const rejection = lastWrite(updateMany);
    expect(rejection.where).toMatchObject({
      status: 'PROCESSING',
      attempts: 1,
    });
    expect(rejection.where.claimedAt).toBeInstanceOf(Date);
    expect(rejection.data).toMatchObject({
      status: 'FAILED',
      claimedAt: null,
      lastError: 'consumer failed',
    });
    expect(rejection.data.nextAttemptAt).toBeInstanceOf(Date);
  });

  it('marks the final failed attempt DEAD and logs severity with event, signal and error', async () => {
    const { relay, updateMany, emitAsync } = setup(7);
    emitAsync.mockRejectedValue(new Error('boom'));
    const loggerError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await relay.processBatch();

    expect(lastWrite(updateMany).data).toMatchObject({ status: 'DEAD' });
    expect(loggerError).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: row.eventName,
        eventId: row.eventId,
        aggregateId: row.aggregateId,
        attempts: 8,
        error: 'boom',
      }),
      'outbox dead',
    );
    loggerError.mockRestore();
  });

  it('recovers abandoned leases and pre-lease deployment rows', async () => {
    const { relay, updateMany, updateManyAndReturn } = setup();
    await relay.processBatch();
    const [finalAttempt] = updateManyAndReturn.mock.calls[0] as [OutboxWrite];
    expect(finalAttempt.where).toMatchObject({
      status: 'PROCESSING',
      attempts: { gte: 8 },
    });
    expect(finalAttempt.data).toMatchObject({ status: 'DEAD' });
    const leaseWindow = finalAttempt.where.OR as {
      claimedAt: { lte: Date } | null;
    }[];
    expect(leaseWindow[0].claimedAt).toHaveProperty('lte');
    expect((leaseWindow[0].claimedAt as { lte: Date }).lte).toBeInstanceOf(
      Date,
    );
    expect(leaseWindow[1]).toEqual({ claimedAt: null });
    const [retry] = writes(updateMany);
    expect(retry.where).toMatchObject({ attempts: { lt: 8 } });
    expect(retry.data).toMatchObject({ status: 'PENDING' });
  });

  it('logs an error when an expired lease sends an ai.signal.routed event to DEAD', async () => {
    const { relay, updateManyAndReturn } = setup();
    const deadRow = {
      eventId: 'ai.signal.routed:email-1',
      eventName: 'ai.signal.routed',
      aggregateId: 'email-1',
      userId: 'user-1',
      attempts: 8,
    };
    updateManyAndReturn.mockResolvedValueOnce([deadRow]);
    const loggerError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await relay.processBatch();

    expect(loggerError).toHaveBeenCalledWith(
      expect.objectContaining({
        ...deadRow,
        error: 'Delivery lease expired after final attempt',
      }),
      'outbox dead',
    );
    loggerError.mockRestore();
  });

  it('treats a lease older than five minutes as abandoned', async () => {
    const { relay, updateManyAndReturn } = setup();
    await relay.processBatch();
    const [finalAttempt] = updateManyAndReturn.mock.calls[0] as [OutboxWrite];
    const leaseWindow = finalAttempt.where.OR as {
      claimedAt: { lte: Date } | null;
    }[];
    const claimedAtCutoff = leaseWindow[0].claimedAt as { lte: Date };
    const leaseAgeMs = Date.now() - claimedAtCutoff.lte.getTime();

    expect(leaseAgeMs).toBeGreaterThanOrEqual(300_000);
    expect(leaseAgeMs).toBeLessThan(301_000);
  });

  it('does not dispatch when another worker wins the claim', async () => {
    const { relay, updateMany, emitAsync } = setup();
    updateMany.mockResolvedValue({ count: 0 });
    await expect(relay.processBatch()).resolves.toBe(0);
    expect(emitAsync).not.toHaveBeenCalled();
  });

  it('wakes the same delivery for a producer after its commit', async () => {
    const { relay, emitAsync } = setup();
    await relay.wake();
    expect(emitAsync).toHaveBeenCalledTimes(1);
  });

  it('resuelve el wake cuando la base falla y deja el reintento al cron', async () => {
    const updateMany = jest.fn().mockRejectedValue(new Error('db down'));
    const relay = new OutboxRelay(
      {
        domainEventOutbox: {
          findFirst: jest.fn(),
          updateMany,
          updateManyAndReturn: jest.fn().mockResolvedValue([]),
        },
      } as never,
      { emitAsync: jest.fn() } as never,
    );

    await expect(relay.wake()).resolves.toBeUndefined();
    expect(updateMany).toHaveBeenCalled();
  });

  it('resuelve el cron cuando la base falla y libera la guarda', async () => {
    const updateMany = jest.fn().mockRejectedValue(new Error('db down'));
    const relay = new OutboxRelay(
      {
        domainEventOutbox: {
          findFirst: jest.fn(),
          updateMany,
          updateManyAndReturn: jest.fn().mockResolvedValue([]),
        },
      } as never,
      { emitAsync: jest.fn() } as never,
    );

    await expect(relay.handleCron()).resolves.toBeUndefined();
    await expect(relay.handleCron()).resolves.toBeUndefined();
    expect(updateMany).toHaveBeenCalledTimes(2);
  });
});
