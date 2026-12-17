import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { OutboxRelay } from '@personal-os/core';
import {
  getPrismaClientClass,
  type PrismaService,
} from '@personal-os/database';
import { AI_SIGNAL_ROUTED_EVENT } from '@personal-os/intelligence';
import {
  createBhdImportHarness,
  type BhdImportHarness,
  type BhdUser,
} from './helpers/bhd-import.harness';

const connectionString = process.env.TEST_DATABASE_URL;
if (
  !connectionString ||
  !['localhost', '127.0.0.1', '[::1]'].includes(
    new URL(connectionString).hostname,
  )
) {
  throw new Error(
    'Signal replay integration tests require a local TEST_DATABASE_URL',
  );
}

const pool = new Pool({ connectionString, max: 4 });
const PrismaClient = getPrismaClientClass();
const prisma = new PrismaClient({
  adapter: new PrismaPg(pool),
}) as PrismaService;
const harness: BhdImportHarness = createBhdImportHarness(prisma);
const userIds: string[] = [];

function purchasePayload({
  merchant = 'Comercio Sintético',
  amount = 125.5,
}: {
  merchant?: string | null;
  amount?: number;
} = {}) {
  return {
    relevance: true,
    semanticType: 'FIN_TRANSACTION',
    routes: ['FINANCE'],
    confidence: 0.95,
    transaction: {
      kind: 'TRANSACTION',
      amount,
      currency: 'DOP',
      transactionDate: '2031-05-01T12:00:00.000Z',
      direction: 'DEBIT',
      ...(merchant ? { merchant } : {}),
      bankReference: `SYN-REF-${randomUUID()}`,
      last4: '1111',
      movementClass: 'PURCHASE',
      bankStatusNormalized: 'APPROVED',
      statusConfidence: 0.95,
    },
  };
}

async function seedSignal({
  user,
  detectedAt,
  payload = purchasePayload(),
}: {
  user: BhdUser;
  detectedAt: Date;
  payload?: unknown;
}): Promise<{ signalId: string; messageId: string }> {
  const messageId = randomUUID();
  await prisma.aiEmailMessage.create({
    data: {
      id: messageId,
      userId: user.userId,
      connectionId: user.connectionId,
      providerMessageId: randomUUID(),
      receivedAt: detectedAt,
      fromAddress: 'alertas@bhd.com.do',
      fromDomain: 'bhd.com.do',
      subject: 'Movimiento sintético',
      contentFingerprint: randomUUID().replaceAll('-', ''),
      templateFingerprint: `template-${messageId}`,
      processingStatus: 'PROCESSED',
      content: { create: { sanitizedBody: 'Cuerpo sintético' } },
    },
  });
  const signalId = `email-${messageId}`;
  await prisma.aiSignal.create({
    data: {
      id: signalId,
      userId: user.userId,
      type: 'FINANCE.TRANSACTION_DETECTED',
      domain: 'FINANCE',
      sourceType: 'EMAIL_MESSAGE',
      sourceId: messageId,
      payload: payload as never,
      status: 'ROUTED',
      priority: 95,
      confidence: 0.95,
      occurredAt: detectedAt,
      detectedAt,
      deduplicationKey: `EMAIL_MESSAGE:${messageId}`,
      correlationKey: `${user.userId}:email:${messageId}`,
    },
  });
  await prisma.domainEventOutbox.create({
    data: {
      eventId: `${AI_SIGNAL_ROUTED_EVENT}:${signalId}`,
      eventName: AI_SIGNAL_ROUTED_EVENT,
      aggregateType: 'AiSignal',
      aggregateId: signalId,
      userId: user.userId,
      payload: { signalId, userId: user.userId },
      status: 'DEAD',
      attempts: 8,
      lastError: 'AI signal routing queue is not configured',
    },
  });
  return { signalId, messageId };
}

async function createUser(suffix: string): Promise<BhdUser> {
  const user = await harness.createUser(suffix);
  userIds.push(user.userId);
  return user;
}

describe('Signal replay with PostgreSQL', () => {
  afterAll(async () => {
    if (userIds.length) {
      await prisma.domainEventOutbox.deleteMany({
        where: { userId: { in: userIds } },
      });
    }
    await harness.deleteUsers(userIds);
    await prisma.$disconnect();
    await pool.end();
  });

  it('dry-run reports recoverable events and signals without changing state', async () => {
    const user = await createUser('dry-run');
    const { signalId, messageId } = await seedSignal({
      user,
      detectedAt: new Date('2031-05-01T10:00:00.000Z'),
    });

    const replay = await harness.replay.replay({ userId: user.userId });

    expect(replay).toMatchObject({
      dryRun: true,
      counts: { events: 1, signals: 1, imported: 0, duplicate: 0 },
    });
    expect(replay.results[0]).toMatchObject({
      signalId,
      status: 'CANDIDATE',
    });
    await expect(
      prisma.aiSignal.findUniqueOrThrow({ where: { id: signalId } }),
    ).resolves.toMatchObject({ status: 'ROUTED' });
    await expect(
      prisma.domainEventOutbox.findUniqueOrThrow({
        where: { eventId: `${AI_SIGNAL_ROUTED_EVENT}:${signalId}` },
      }),
    ).resolves.toMatchObject({ status: 'DEAD' });
    await expect(
      prisma.finTransaction.count({
        where: { userId: user.userId, importReference: signalId },
      }),
    ).resolves.toBe(0);
    await expect(
      prisma.finSignalImport.count({
        where: { userId: user.userId, sourceEmailMessageId: messageId },
      }),
    ).resolves.toBe(0);
  });

  it('replays once, then reports the same explicit batch as already imported', async () => {
    const user = await createUser('idempotent');
    const { signalId } = await seedSignal({
      user,
      detectedAt: new Date('2031-05-02T10:00:00.000Z'),
    });

    const first = await harness.replay.replay({
      dryRun: false,
      userId: user.userId,
    });

    expect(first.results[0]).toMatchObject({
      signalId,
      status: 'IMPORTED',
      outcome: 'APPLIED',
    });
    const transactionId = first.results[0].transactionId;
    expect(transactionId).toEqual(expect.any(String));
    const transaction = await prisma.finTransaction.findUniqueOrThrow({
      where: { id: transactionId! },
    });
    expect(transaction).toMatchObject({
      source: 'EMAIL',
      status: 'CONFIRMED',
      type: 'DEBIT',
      importReference: signalId,
      cardId: user.cardId,
      accountId: null,
    });
    await expect(
      prisma.aiSignal.findUniqueOrThrow({ where: { id: signalId } }),
    ).resolves.toMatchObject({ status: 'CONSUMED' });
    const outbox = await prisma.domainEventOutbox.findUniqueOrThrow({
      where: { eventId: `${AI_SIGNAL_ROUTED_EVENT}:${signalId}` },
    });
    expect(outbox).toMatchObject({
      status: 'COMPLETED',
      lastError: null,
      claimedAt: null,
    });
    expect(outbox.processedAt).toBeInstanceOf(Date);
    await expect(
      prisma.finSignalImport.findUniqueOrThrow({
        where: { userId_signalId: { userId: user.userId, signalId } },
      }),
    ).resolves.toMatchObject({ status: 'IMPORTED', transactionId });

    const second = await harness.replay.replay({
      dryRun: false,
      userId: user.userId,
    });
    expect(second.counts).toMatchObject({
      events: 0,
      signals: 0,
      imported: 0,
      duplicate: 0,
    });

    const explicitAgain = await harness.replay.replay({
      dryRun: false,
      userId: user.userId,
      signalIds: [signalId],
    });
    expect(explicitAgain.counts).toMatchObject({
      signals: 1,
      imported: 0,
      duplicate: 1,
    });
    expect(explicitAgain.results[0]).toMatchObject({
      status: 'DUPLICATE',
      reason: 'SIGNAL_ALREADY_CONSUMED',
      transactionId,
    });
    await expect(
      prisma.finTransaction.count({
        where: { userId: user.userId, importReference: signalId },
      }),
    ).resolves.toBe(1);
  });

  it('bounds recovery by user, date range and batch size', async () => {
    const firstUser = await createUser('bounded-a');
    const secondUser = await createUser('bounded-b');
    const january = await seedSignal({
      user: firstUser,
      detectedAt: new Date('2031-01-15T10:00:00.000Z'),
    });
    const march = await seedSignal({
      user: firstUser,
      detectedAt: new Date('2031-03-15T10:00:00.000Z'),
    });
    const otherUserSignal = await seedSignal({
      user: secondUser,
      detectedAt: new Date('2031-01-20T10:00:00.000Z'),
    });

    const januaryDryRun = await harness.replay.replay({
      userId: firstUser.userId,
      from: '2031-01-01T00:00:00.000Z',
      to: '2031-01-31T23:59:59.999Z',
    });
    expect(januaryDryRun.counts).toMatchObject({ events: 1, signals: 1 });
    expect(januaryDryRun.results[0].signalId).toBe(january.signalId);

    const oneByOne = await harness.replay.replay({
      dryRun: false,
      userId: firstUser.userId,
      limit: 1,
    });
    expect(oneByOne.counts).toMatchObject({ events: 1, signals: 1 });
    expect(oneByOne.results[0].signalId).toBe(january.signalId);

    const remaining = await harness.replay.replay({
      dryRun: false,
      userId: firstUser.userId,
      limit: 1,
    });
    expect(remaining.counts).toMatchObject({ events: 1, signals: 1 });
    expect(remaining.results[0].signalId).toBe(march.signalId);
    await expect(
      prisma.finTransaction.count({
        where: { userId: firstUser.userId, source: 'EMAIL' },
      }),
    ).resolves.toBe(2);
    await expect(
      prisma.finTransaction.count({
        where: { userId: secondUser.userId, source: 'EMAIL' },
      }),
    ).resolves.toBe(0);
    await expect(
      prisma.aiSignal.findUniqueOrThrow({
        where: { id: otherUserSignal.signalId },
      }),
    ).resolves.toMatchObject({ status: 'ROUTED' });
  });

  it('retries a retryable target review and imports the movement once', async () => {
    const user = await createUser('retryable-review');
    const { signalId, messageId } = await seedSignal({
      user,
      detectedAt: new Date('2031-05-03T10:00:00.000Z'),
    });
    await prisma.finSignalImport.create({
      data: {
        userId: user.userId,
        signalId,
        sourceEmailMessageId: messageId,
        status: 'REVIEW_REQUIRED',
        reviewReason: 'NO_LEDGER_TARGET',
        candidate: {},
      },
    });

    const replay = await harness.replay.replay({
      dryRun: false,
      userId: user.userId,
    });

    expect(replay.results[0]).toMatchObject({
      status: 'IMPORTED',
      outcome: 'APPLIED',
    });
    await expect(
      prisma.finTransaction.count({
        where: { userId: user.userId, importReference: signalId },
      }),
    ).resolves.toBe(1);
    await expect(
      prisma.finSignalImport.findUniqueOrThrow({
        where: { userId_signalId: { userId: user.userId, signalId } },
      }),
    ).resolves.toMatchObject({ status: 'IMPORTED' });
  });

  it('keeps a non-retryable review in place and creates no movement', async () => {
    const user = await createUser('non-retryable-review');
    const { signalId, messageId } = await seedSignal({
      user,
      detectedAt: new Date('2031-05-04T10:00:00.000Z'),
    });
    await prisma.finSignalImport.create({
      data: {
        userId: user.userId,
        signalId,
        sourceEmailMessageId: messageId,
        status: 'REVIEW_REQUIRED',
        reviewReason: 'REVERSAL_ORIGINAL_AMBIGUOUS',
        candidate: {},
      },
    });

    const replay = await harness.replay.replay({
      dryRun: false,
      userId: user.userId,
    });

    expect(replay.results[0]).toMatchObject({
      status: 'REVIEW_REQUIRED',
      reason: 'REVERSAL_ORIGINAL_AMBIGUOUS',
      transactionId: null,
    });
    await expect(
      prisma.finTransaction.count({
        where: { userId: user.userId, importReference: signalId },
      }),
    ).resolves.toBe(0);
    await expect(
      prisma.finSignalImport.findUniqueOrThrow({
        where: { userId_signalId: { userId: user.userId, signalId } },
      }),
    ).resolves.toMatchObject({
      status: 'REVIEW_REQUIRED',
      reviewReason: 'REVERSAL_ORIGINAL_AMBIGUOUS',
    });
    const storedSignal = await prisma.aiSignal.findUniqueOrThrow({
      where: { id: signalId },
    });
    expect(storedSignal.status).toBe('ROUTED');
    expect(storedSignal.payload).toMatchObject({
      consumption: {
        outcome: 'REVIEW_REQUIRED',
        reason: 'REVERSAL_ORIGINAL_AMBIGUOUS',
      },
    });
  });

  it('imports valid movements without merchant or category using null links and no fake catalogs', async () => {
    const user = await createUser('no-merchant-category');
    const withoutMerchant = await seedSignal({
      user,
      detectedAt: new Date('2031-05-05T10:00:00.000Z'),
      payload: purchasePayload({ merchant: null, amount: 50 }),
    });
    const withoutCategory = await seedSignal({
      user,
      detectedAt: new Date('2031-05-06T10:00:00.000Z'),
      payload: purchasePayload({
        merchant: 'Tienda Sin Categoría',
        amount: 75,
      }),
    });

    const replay = await harness.replay.replay({
      dryRun: false,
      userId: user.userId,
    });

    expect(replay.counts.imported).toBe(2);
    const placeholder = await prisma.finTransaction.findFirstOrThrow({
      where: { userId: user.userId, importReference: withoutMerchant.signalId },
    });
    expect(placeholder).toMatchObject({
      merchant: 'Comercio desconocido',
      merchantId: null,
      categoryId: null,
    });
    const branded = await prisma.finTransaction.findFirstOrThrow({
      where: { userId: user.userId, importReference: withoutCategory.signalId },
    });
    expect(branded.merchantId).toEqual(expect.any(String));
    expect(branded.categoryId).toBeNull();
    await expect(
      prisma.finMerchant.count({ where: { userId: user.userId } }),
    ).resolves.toBe(1);
    await expect(
      prisma.finCategory.count({ where: { userId: user.userId } }),
    ).resolves.toBe(0);
  });

  it('logs severity with event, signal and error when an ai.signal.routed event becomes DEAD', async () => {
    const user = await createUser('dead-alert');
    const eventId = `ai.signal.routed:alert-${randomUUID()}`;
    await prisma.domainEventOutbox.create({
      data: {
        eventId,
        eventName: AI_SIGNAL_ROUTED_EVENT,
        aggregateType: 'AiSignal',
        aggregateId: 'signal-dead-alert',
        userId: user.userId,
        payload: { signalId: 'signal-dead-alert', userId: user.userId },
        status: 'PENDING',
        attempts: 7,
      },
    });
    const relay = new OutboxRelay(prisma, {
      emitAsync: () =>
        Promise.reject(new Error('AI signal routing queue is not configured')),
    } as never);
    const loggerError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await relay.processBatch();

    const stored = await prisma.domainEventOutbox.findUniqueOrThrow({
      where: { eventId },
    });
    expect(stored).toMatchObject({
      status: 'DEAD',
      lastError: 'AI signal routing queue is not configured',
    });
    expect(loggerError).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: AI_SIGNAL_ROUTED_EVENT,
        eventId,
        aggregateId: 'signal-dead-alert',
        error: 'AI signal routing queue is not configured',
      }),
      'outbox dead',
    );
    loggerError.mockRestore();
  });
});
