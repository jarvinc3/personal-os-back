import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { getPrismaClientClass } from '@personal-os/database';
import { AiActionsRepository } from '@personal-os/intelligence';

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

describe('Retención de datos del agente en PostgreSQL', () => {
  afterAll(async () => {
    const userIds = [...createdUserIds];
    if (userIds.length) {
      await prisma.authDeletionOutbox.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await prisma.$disconnect();
    await pool.end();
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
