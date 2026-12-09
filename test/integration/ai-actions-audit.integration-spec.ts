import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { getPrismaClientClass } from '@personal-os/database';
import { AiActionsRepository } from '@personal-os/intelligence';

const connectionString = process.env.TEST_DATABASE_URL;
if (!connectionString) {
  throw new Error(
    'AI actions audit integration tests require TEST_DATABASE_URL',
  );
}
const testUrl = new URL(connectionString);
if (!['localhost', '127.0.0.1', '[::1]'].includes(testUrl.hostname)) {
  throw new Error(
    'AI actions audit integration tests require a local database',
  );
}

const pool = new Pool({ connectionString, max: 4 });
const PrismaClient = getPrismaClientClass();
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
const createdUserIds = new Set<string>();
const repository = new AiActionsRepository(prisma as never);

async function createUser(): Promise<string> {
  const userId = randomUUID();
  createdUserIds.add(userId);
  await prisma.user.create({
    data: {
      id: userId,
      email: `${userId}@ai-actions-audit.integration.test`,
      fullName: 'Fixture de auditoría de acciones',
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

function actionFixture(userId: string, conversationId: string) {
  return {
    originType: 'AGENT_CONVERSATION',
    originReference: `${conversationId}:invocation-1:call-1`,
    conversationId,
    userId,
    actionType: 'finance_budget_update_limit',
    targetModule: 'finance',
    actionVersion: 1,
    payload: { budgetId: '0f5a1b0c-3c9c-4c58-b0e6-9c4b1e2a7d10' },
    policy: 'CONFIRM_REQUIRED' as const,
    policyVersion: 'ai-10-v1',
    argumentDigest: 'digest-1',
  };
}

describe('Auditoría de acciones del agente', () => {
  afterAll(async () => {
    const userIds = [...createdUserIds];
    if (userIds.length) {
      await prisma.aiAction.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.aiConversation.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await prisma.$disconnect();
    await pool.end();
  });

  it('guarda la conversación, la versión y el momento de confirmar', async () => {
    const userId = await createUser();
    const conversationId = await createConversation(userId);
    const created = await repository.create(
      actionFixture(userId, conversationId),
    );

    await repository.claimForExecution(created.id, userId);
    const confirmed = await repository.findById(created.id, userId);

    expect(confirmed).toMatchObject({
      conversationId,
      actionVersion: 1,
      cancelledAt: null,
      undoneAt: null,
    });
    expect(confirmed?.confirmedAt).toBeInstanceOf(Date);
  });

  it('guarda el momento de cancelar', async () => {
    const userId = await createUser();
    const conversationId = await createConversation(userId);
    const created = await repository.create(
      actionFixture(userId, conversationId),
    );

    await repository.claimForCancel(created.id, userId);
    const cancelled = await repository.findById(created.id, userId);

    expect(cancelled?.status).toBe('CANCELLED');
    expect(cancelled?.cancelledAt).toBeInstanceOf(Date);
    expect(cancelled?.confirmedAt).toBeNull();
  });

  it('conserva la acción con la conversación en nulo cuando se borra el chat', async () => {
    const userId = await createUser();
    const conversationId = await createConversation(userId);
    const created = await repository.create(
      actionFixture(userId, conversationId),
    );

    await prisma.aiConversation.delete({ where: { id: conversationId } });
    const surviving = await repository.findById(created.id, userId);

    expect(surviving).toMatchObject({
      id: created.id,
      status: 'PENDING',
      conversationId: null,
      actionVersion: 1,
    });
  });
});
