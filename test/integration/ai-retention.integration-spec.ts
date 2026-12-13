import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { DAY_MS } from '@personal-os/contracts';
import { getPrismaClientClass } from '@personal-os/database';
import { AiActionsRepository } from '@personal-os/intelligence';
// eslint-disable-next-line no-restricted-imports -- El test ejecuta el scheduler real de la purga, que el barrel no expone.
import { AiEmailRetentionScheduler } from '../../packages/intelligence/src/email/ai-email-retention.scheduler';
// eslint-disable-next-line no-restricted-imports -- El test escribe la verificación con la misma clave de destino que lee la purga.
import { REVIEW_TARGET_TYPE } from '../../packages/intelligence/src/evidence/email-evidence.constants';

const connectionString = process.env.TEST_DATABASE_URL;
if (!connectionString) {
  throw new Error('AI retention integration tests require TEST_DATABASE_URL');
}
const testUrl = new URL(connectionString);
if (!['localhost', '127.0.0.1', '[::1]'].includes(testUrl.hostname)) {
  throw new Error('AI retention integration tests require a local database');
}

const pool = new Pool({ connectionString, max: 4 });
const PrismaClient = getPrismaClientClass();
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
const createdUserIds = new Set<string>();
const actions = new AiActionsRepository(prisma as never);

async function createUser(label: string): Promise<string> {
  const userId = randomUUID();
  createdUserIds.add(userId);
  await prisma.user.create({
    data: {
      id: userId,
      email: `${userId}@ai-retention.integration.test`,
      fullName: `Fixture de retención ${label}`,
    },
  });
  return userId;
}

async function createConversation(userId: string): Promise<string> {
  const conversation = await prisma.aiConversation.create({
    data: { userId },
  });
  return conversation.id;
}

async function createAction({
  userId,
  conversationId,
  createdAt,
}: {
  userId: string;
  conversationId: string;
  createdAt: Date;
}): Promise<string> {
  const action = await prisma.aiAction.create({
    data: {
      originType: 'AGENT_CONVERSATION',
      originReference: `${conversationId}:invocation-1:call-1`,
      conversationId,
      userId,
      actionType: 'finance_budget_update_limit',
      targetModule: 'finance',
      actionVersion: 1,
      payload: {
        budgetId: randomUUID(),
        categoryName: 'Comida',
        currentLimit: '6500.00',
        proposedLimit: '8000.00',
      },
      policy: 'CONFIRM_REQUIRED',
      policyVersion: 'ai-10-v1',
      argumentDigest: 'digest-1',
      status: 'SUCCESS',
      result: { ok: true, data: { limitAmount: '8000.00' } },
      createdAt,
    },
  });
  return action.id;
}

async function createConnection(userId: string): Promise<string> {
  const connection = await prisma.aiEmailConnection.create({
    data: {
      userId,
      emailAddress: `${userId}@ai-retention.integration.test`,
      accessTokenEncrypted: 'token-cifrado-de-prueba',
    },
    select: { id: true },
  });
  return connection.id;
}

async function createEmailWithRawBody({
  userId,
  connectionId,
  label,
  createdAt,
  processingStatus,
}: {
  userId: string;
  connectionId: string;
  label: string;
  createdAt: Date;
  processingStatus: 'PROCESSED' | 'REVIEW_REQUIRED';
}): Promise<string> {
  const message = await prisma.aiEmailMessage.create({
    data: {
      userId,
      connectionId,
      providerMessageId: `${label}-${randomUUID()}`,
      receivedAt: createdAt,
      fromAddress: 'banco@bhd.com.do',
      fromDomain: 'bhd.com.do',
      subject: `Fixture ${label}`,
      contentFingerprint: randomUUID().replaceAll('-', '').padEnd(64, '0'),
      processingStatus,
      createdAt,
      content: {
        create: {
          rawBody: `Cuerpo crudo de ${label}`,
          sanitizedBody: `Cuerpo saneado de ${label}`,
          canonicalBody: `Cuerpo canónico de ${label}`,
          snippet: `Extracto de ${label}`,
          retentionExpiresAt: new Date(createdAt.getTime() + 7 * DAY_MS),
        },
      },
    },
    select: { id: true },
  });
  return message.id;
}

function contentOf(messageId: string) {
  return prisma.aiEmailMessageContent.findUniqueOrThrow({
    where: { messageId },
    select: { rawBody: true, canonicalBody: true, retentionExpiresAt: true },
  });
}

describe('Retención de datos del agente en PostgreSQL', () => {
  afterAll(async () => {
    const userIds = [...createdUserIds];
    if (userIds.length) {
      await prisma.authDeletionOutbox.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
  });

  it('resume solo las acciones de más de 12 meses y no repite el trabajo', async () => {
    const now = new Date('2026-12-09T08:00:00.000Z');
    const cutoff = new Date('2025-12-09T08:00:00.000Z');
    const userId = await createUser('retención');
    const conversationId = await createConversation(userId);
    const expiredId = await createAction({
      userId,
      conversationId,
      createdAt: new Date('2025-11-01T10:00:00.000Z'),
    });
    const freshId = await createAction({
      userId,
      conversationId,
      createdAt: new Date('2026-01-01T10:00:00.000Z'),
    });

    const pending = await actions.listPendingRedaction({
      cutoff,
      take: 100,
    });
    expect(pending.map((row) => row.id)).toEqual([expiredId]);

    await expect(
      actions.redactSummary({
        ids: [expiredId],
        summary: { ok: true },
        redactedAt: now,
      }),
    ).resolves.toBe(1);

    const expired = await prisma.aiAction.findUniqueOrThrow({
      where: { id: expiredId },
    });
    expect(expired).toMatchObject({
      actionType: 'finance_budget_update_limit',
      status: 'SUCCESS',
      payload: {},
      result: { ok: true },
      undoPayload: null,
      argumentDigest: null,
      originReference: null,
      conversationId: null,
      redactedAt: now,
    });
    expect(expired.createdAt).toEqual(new Date('2025-11-01T10:00:00.000Z'));

    const fresh = await prisma.aiAction.findUniqueOrThrow({
      where: { id: freshId },
    });
    expect(fresh).toMatchObject({
      payload: expect.objectContaining({ categoryName: 'Comida' }),
      result: { ok: true, data: { limitAmount: '8000.00' } },
      argumentDigest: 'digest-1',
      redactedAt: null,
    });

    await expect(
      actions.listPendingRedaction({ cutoff, take: 100 }),
    ).resolves.toEqual([]);
  });

  it('borrar la cuenta elimina memorias, acciones, conversaciones y mensajes', async () => {
    const alice = await createUser('alice');
    const bob = await createUser('bob');

    const seed = async (userId: string) => {
      const conversationId = await createConversation(userId);
      await prisma.aiConversationMessage.create({
        data: {
          conversationId,
          userId,
          role: 'USER',
          content: '¿Cuánto gasté en comida?',
        },
      });
      await prisma.aiMemory.create({
        data: {
          userId,
          content: 'El café va en Comida',
          confirmed: true,
        },
      });
      await createAction({
        userId,
        conversationId,
        createdAt: new Date('2026-12-01T10:00:00.000Z'),
      });
    };
    await seed(alice);
    await seed(bob);

    await prisma.user.delete({ where: { id: alice } });

    const countFor = (userId: string) =>
      Promise.all([
        prisma.aiMemory.count({ where: { userId } }),
        prisma.aiAction.count({ where: { userId } }),
        prisma.aiConversation.count({ where: { userId } }),
        prisma.aiConversationMessage.count({ where: { userId } }),
      ]);

    await expect(countFor(alice)).resolves.toEqual([0, 0, 0, 0]);
    await expect(countFor(bob)).resolves.toEqual([1, 1, 1, 1]);
  });
});

describe('Purga del cuerpo crudo de los correos', () => {
  const now = new Date('2026-12-09T08:00:00.000Z');
  const retention = new AiEmailRetentionScheduler(prisma as never);

  afterAll(async () => {
    const userIds = [...createdUserIds];
    if (userIds.length) {
      await prisma.aiHumanVerification.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
  });

  it('borra a los 7 días, conserva el pendiente de revisión y lo borra al verificarse', async () => {
    const userId = await createUser('cuerpo crudo');
    const connectionId = await createConnection(userId);
    const processedId = await createEmailWithRawBody({
      userId,
      connectionId,
      label: 'procesado',
      createdAt: new Date(now.getTime() - 8 * DAY_MS),
      processingStatus: 'PROCESSED',
    });
    const pendingId = await createEmailWithRawBody({
      userId,
      connectionId,
      label: 'pendiente',
      createdAt: new Date(now.getTime() - 8 * DAY_MS),
      processingStatus: 'REVIEW_REQUIRED',
    });
    const freshId = await createEmailWithRawBody({
      userId,
      connectionId,
      label: 'reciente',
      createdAt: new Date(now.getTime() - 6 * DAY_MS),
      processingStatus: 'PROCESSED',
    });

    await retention.purgeExpiredRawContent(now);

    await expect(contentOf(processedId)).resolves.toEqual({
      rawBody: null,
      canonicalBody: 'Cuerpo canónico de procesado',
      retentionExpiresAt: null,
    });
    await expect(contentOf(pendingId)).resolves.toMatchObject({
      rawBody: 'Cuerpo crudo de pendiente',
      canonicalBody: 'Cuerpo canónico de pendiente',
    });
    await expect(contentOf(freshId)).resolves.toMatchObject({
      rawBody: 'Cuerpo crudo de reciente',
      canonicalBody: 'Cuerpo canónico de reciente',
    });

    await prisma.aiHumanVerification.create({
      data: {
        userId,
        verifierRole: 'ADMIN',
        targetType: REVIEW_TARGET_TYPE,
        targetId: pendingId,
        verdict: 'CONFIRMED',
      },
    });

    await retention.purgeExpiredRawContent(now);

    await expect(contentOf(pendingId)).resolves.toEqual({
      rawBody: null,
      canonicalBody: 'Cuerpo canónico de pendiente',
      retentionExpiresAt: null,
    });
    await expect(contentOf(freshId)).resolves.toMatchObject({
      rawBody: 'Cuerpo crudo de reciente',
      canonicalBody: 'Cuerpo canónico de reciente',
    });
  });
});

afterAll(async () => {
  await prisma.$disconnect();
  await pool.end();
});
