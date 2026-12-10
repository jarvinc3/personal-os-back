import { Prisma } from '@personal-os/database';
import { AiActionsRepository } from './ai-actions.repository';

describe('AiActionsRepository', () => {
  it('claims only a PENDING action owned by the confirming user', async () => {
    const claimed = { id: 'action-1', userId: 'user-1', status: 'RUNNING' };
    const prisma = {
      aiAction: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findFirst: jest.fn().mockResolvedValue(claimed),
      },
    };
    const repository = new AiActionsRepository(prisma as never);

    await expect(
      repository.claimForExecution('action-1', 'user-1'),
    ).resolves.toEqual(claimed);
    expect(prisma.aiAction.updateMany).toHaveBeenCalledWith({
      where: { id: 'action-1', status: 'PENDING', userId: 'user-1' },
      data: {
        status: 'RUNNING',
        executedAt: expect.any(Date),
        confirmedAt: expect.any(Date),
      },
    });
    expect(prisma.aiAction.findFirst).toHaveBeenCalledWith({
      where: { id: 'action-1', userId: 'user-1' },
    });
  });

  it('does not load or execute an action when another request already claimed it', async () => {
    const prisma = {
      aiAction: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findFirst: jest.fn(),
      },
    };
    const repository = new AiActionsRepository(prisma as never);

    await expect(
      repository.claimForExecution('action-1', 'user-1'),
    ).resolves.toBeNull();
    expect(prisma.aiAction.findFirst).not.toHaveBeenCalled();
  });

  it('only updates a claimed RUNNING action and records terminal execution time', async () => {
    const prisma = {
      aiAction: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const repository = new AiActionsRepository(prisma as never);

    await repository.updateStatus('action-1', 'user-1', 'SUCCESS', {
      ok: true,
    });
    expect(prisma.aiAction.updateMany).toHaveBeenCalledWith({
      where: { id: 'action-1', userId: 'user-1', status: 'RUNNING' },
      data: {
        status: 'SUCCESS',
        result: { ok: true },
        executedAt: expect.any(Date),
      },
    });
  });

  it('fails stale claims with a typed, sanitized timeout result', async () => {
    const prisma = {
      aiAction: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
    };
    const repository = new AiActionsRepository(prisma as never);
    const cutoff = new Date('2026-11-02T10:00:00Z');

    await expect(repository.failStaleRunning(cutoff)).resolves.toBe(2);
    expect(prisma.aiAction.updateMany).toHaveBeenCalledWith({
      where: { status: 'RUNNING', executedAt: { lt: cutoff } },
      data: {
        status: 'FAILED',
        result: { ok: false, error: 'ACTION_TIMEOUT' },
        executedAt: expect.any(Date),
      },
    });
  });

  it('lista solo lo vencido y todavía sin resumir', async () => {
    const prisma = {
      aiAction: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const repository = new AiActionsRepository(prisma as never);
    const cutoff = new Date('2025-12-09T08:00:00Z');

    await repository.listPendingRedaction({ cutoff, take: 500 });

    expect(prisma.aiAction.findMany).toHaveBeenCalledWith({
      where: { createdAt: { lt: cutoff }, redactedAt: null },
      select: { id: true, result: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 500,
    });
  });

  it('deja el resumen y borra la carga y las referencias', async () => {
    const prisma = {
      aiAction: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
    };
    const repository = new AiActionsRepository(prisma as never);
    const redactedAt = new Date('2026-12-09T08:00:00Z');

    await expect(
      repository.redactSummary({
        ids: ['action-1', 'action-2'],
        summary: { ok: true },
        redactedAt,
      }),
    ).resolves.toBe(2);

    expect(prisma.aiAction.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['action-1', 'action-2'] }, redactedAt: null },
      data: {
        payload: {},
        result: { ok: true },
        undoPayload: Prisma.DbNull,
        argumentDigest: null,
        originReference: null,
        conversationId: null,
        redactedAt,
      },
    });
  });

  it('pide una fila de más para saber si hay página siguiente', async () => {
    const prisma = {
      aiAction: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const repository = new AiActionsRepository(prisma as never);

    await repository.listForUser('user-1', { limit: 20, after: null });

    expect(prisma.aiAction.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 21,
    });
  });

  it('combina módulo, estado, fechas y cursor sin pisar el where', async () => {
    const prisma = {
      aiAction: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const repository = new AiActionsRepository(prisma as never);
    const after = {
      createdAt: new Date('2026-11-02T10:00:00Z'),
      id: 'action-5',
    };
    const from = new Date('2026-11-01T00:00:00Z');
    const to = new Date('2026-11-30T23:59:59.999Z');

    await repository.listForUser('user-1', {
      limit: 10,
      after,
      module: 'finance',
      state: 'applied',
      from,
      to,
    });

    expect(prisma.aiAction.findMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        targetModule: 'finance',
        status: 'SUCCESS',
        undoneAt: null,
        AND: [
          { createdAt: { gte: from, lte: to } },
          {
            OR: [
              { createdAt: { lt: after.createdAt } },
              { createdAt: after.createdAt, id: { lt: after.id } },
            ],
          },
        ],
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 11,
    });
  });

  it('filtra las deshechas por su marca', async () => {
    const prisma = {
      aiAction: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const repository = new AiActionsRepository(prisma as never);

    await repository.listForUser('user-1', {
      limit: 20,
      after: null,
      state: 'undone',
    });

    expect(prisma.aiAction.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', undoneAt: { not: null } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 21,
    });
  });
});

describe('AiActionsRepository: modelo que propone', () => {
  it('guarda el proveedor y el modelo de la llamada', async () => {
    const created = { id: 'action-1', provider: 'Groq', model: 'model-1' };
    const prisma = {
      aiAction: { create: jest.fn().mockResolvedValue(created) },
    };
    const repository = new AiActionsRepository(prisma as never);

    await repository.create({
      userId: 'user-1',
      actionType: 'finance_budget_update_limit',
      targetModule: 'finance',
      payload: { budgetId: 'budget-1' },
      policy: 'CONFIRM_REQUIRED',
      policyVersion: 'ai-10-v1',
      argumentDigest: 'digest-1',
      provider: 'Groq',
      model: 'model-1',
    });

    expect(prisma.aiAction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ provider: 'Groq', model: 'model-1' }),
    });
  });

  it('sin modelo deja las columnas en nulo', async () => {
    const prisma = {
      aiAction: { create: jest.fn().mockResolvedValue({ id: 'action-1' }) },
    };
    const repository = new AiActionsRepository(prisma as never);

    await repository.create({
      userId: 'user-1',
      actionType: 'finance_budget_update_limit',
      targetModule: 'finance',
      payload: { budgetId: 'budget-1' },
      policy: 'CONFIRM_REQUIRED',
      policyVersion: 'ai-10-v1',
      argumentDigest: 'digest-1',
    });

    expect(prisma.aiAction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ provider: undefined, model: undefined }),
    });
  });
});

describe('AiActionsRepository: pasos de un grupo', () => {
  it('guarda el grupo con el que se registra el paso', async () => {
    const created = { id: 'action-1', groupId: 'group-1' };
    const prisma = {
      aiAction: { create: jest.fn().mockResolvedValue(created) },
    };
    const repository = new AiActionsRepository(prisma as never);

    await repository.create({
      userId: 'user-1',
      actionType: 'finance_budget_update_limit',
      targetModule: 'finance',
      groupId: 'group-1',
      payload: { budgetId: 'budget-1' },
      policy: 'CONFIRM_REQUIRED',
      policyVersion: 'ai-10-v1',
      argumentDigest: 'digest-1',
    });

    expect(prisma.aiAction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ groupId: 'group-1' }),
    });
  });

  it('cancela solo los pasos pendientes del grupo del dueño', async () => {
    const prisma = {
      aiAction: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
    };
    const repository = new AiActionsRepository(prisma as never);

    await expect(
      repository.cancelPendingInGroup({
        groupId: 'group-1',
        userId: 'user-1',
        exceptActionId: 'action-2',
      }),
    ).resolves.toBe(2);
    expect(prisma.aiAction.updateMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        groupId: 'group-1',
        status: 'PENDING',
        id: { not: 'action-2' },
      },
      data: {
        status: 'CANCELLED',
        cancelledAt: expect.any(Date),
        executedAt: expect.any(Date),
      },
    });
  });
});
