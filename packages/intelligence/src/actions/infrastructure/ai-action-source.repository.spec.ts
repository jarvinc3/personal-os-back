import { AiActionSourceRepository } from './ai-action-source.repository';

type TestAction = {
  id: string;
  originType: string;
  originReference: string | null;
};

function action(overrides: Partial<TestAction> = {}): TestAction {
  return {
    id: 'action-1',
    originType: 'AGENT_SUGGESTION',
    originReference: 'suggestion-1',
    ...overrides,
  };
}

function setup() {
  const prisma = {
    aiProactiveSuggestion: { findMany: jest.fn().mockResolvedValue([]) },
    aiSignal: { findMany: jest.fn().mockResolvedValue([]) },
    aiEmailMessage: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const repository = new AiActionSourceRepository(prisma as never);
  return { repository, prisma };
}

const message = {
  id: 'email-1',
  subject: 'Cargo en tu tarjeta',
  fromAddress: 'alertas@banco.test',
  receivedAt: new Date('2026-11-02T09:00:00.000Z'),
};

describe('AiActionSourceRepository', () => {
  it('resuelve la sugerencia proactiva, su señal y el correo', async () => {
    const { repository, prisma } = setup();
    prisma.aiProactiveSuggestion.findMany.mockResolvedValue([
      {
        id: 'suggestion-1',
        signalId: 'signal-1',
        signalType: 'FINANCE.TRANSACTION_DETECTED',
      },
    ]);
    prisma.aiSignal.findMany.mockResolvedValue([
      { id: 'signal-1', sourceType: 'EMAIL_MESSAGE', sourceId: 'email-1' },
    ]);
    prisma.aiEmailMessage.findMany.mockResolvedValue([message]);

    const resolutions = await repository.resolveForActions('user-1', [
      action(),
    ]);

    expect(resolutions.get('action-1')).toEqual({
      availability: 'available',
      message,
    });
    expect(prisma.aiProactiveSuggestion.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', id: { in: ['suggestion-1'] } },
      select: { id: true, signalId: true, signalType: true },
    });
    expect(prisma.aiSignal.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', id: { in: ['signal-1'] } },
      select: { id: true, sourceType: true, sourceId: true },
    });
    expect(prisma.aiEmailMessage.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', id: { in: ['email-1'] } },
      select: {
        id: true,
        subject: true,
        fromAddress: true,
        receivedAt: true,
      },
    });
  });

  it('deja la fuente vacía si la señal del correo ya no está', async () => {
    const { repository, prisma } = setup();
    prisma.aiProactiveSuggestion.findMany.mockResolvedValue([
      {
        id: 'suggestion-1',
        signalId: 'signal-1',
        signalType: 'FINANCE.TRANSACTION_DETECTED',
      },
    ]);

    const resolutions = await repository.resolveForActions('user-1', [
      action(),
    ]);

    expect(resolutions.get('action-1')).toEqual({
      availability: 'unavailable',
    });
    expect(prisma.aiEmailMessage.findMany).not.toHaveBeenCalled();
  });

  it('deja la fuente vacía si el correo ya no está', async () => {
    const { repository, prisma } = setup();
    prisma.aiProactiveSuggestion.findMany.mockResolvedValue([
      {
        id: 'suggestion-1',
        signalId: 'signal-1',
        signalType: 'FINANCE.TRANSACTION_DETECTED',
      },
    ]);
    prisma.aiSignal.findMany.mockResolvedValue([
      { id: 'signal-1', sourceType: 'EMAIL_MESSAGE', sourceId: 'email-1' },
    ]);

    const resolutions = await repository.resolveForActions('user-1', [
      action(),
    ]);

    expect(resolutions.get('action-1')).toEqual({
      availability: 'unavailable',
    });
  });

  it('no inventa fuente para una sugerencia de vista ni para una señal sin correo', async () => {
    const { repository, prisma } = setup();
    prisma.aiProactiveSuggestion.findMany.mockResolvedValue([
      {
        id: 'suggestion-1',
        signalId: 'signal-1',
        signalType: 'FINANCE.TRANSACTION_DETECTED',
      },
    ]);
    prisma.aiSignal.findMany.mockResolvedValue([
      { id: 'signal-1', sourceType: 'SYSTEM', sourceId: 'event-1' },
    ]);

    const resolutions = await repository.resolveForActions('user-1', [
      action(),
      action({ id: 'action-2', originReference: 'view-suggestion-1' }),
      action({ id: 'action-3', originType: 'AGENT_CONVERSATION' }),
    ]);

    expect(resolutions.size).toBe(0);
  });

  it('resuelve el correo directo y lo deja vacío si ya no está', async () => {
    const { repository, prisma } = setup();
    prisma.aiEmailMessage.findMany.mockResolvedValue([message]);
    const direct = action({
      originType: 'AGENT_EMAIL',
      originReference: 'email-1',
    });

    await expect(
      repository.resolveForActions('user-1', [direct]),
    ).resolves.toEqual(
      new Map([['action-1', { availability: 'available', message }]]),
    );

    prisma.aiEmailMessage.findMany.mockResolvedValue([]);
    await expect(
      repository.resolveForActions('user-1', [direct]),
    ).resolves.toEqual(
      new Map([['action-1', { availability: 'unavailable' }]]),
    );
  });

  it('no expone el correo de otro usuario', async () => {
    const { repository, prisma } = setup();
    const direct = action({
      originType: 'AGENT_EMAIL',
      originReference: 'email-de-otro',
    });

    const resolutions = await repository.resolveForActions('user-1', [direct]);

    expect(resolutions.get('action-1')).toEqual({
      availability: 'unavailable',
    });
    expect(prisma.aiEmailMessage.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', id: { in: ['email-de-otro'] } },
      select: {
        id: true,
        subject: true,
        fromAddress: true,
        receivedAt: true,
      },
    });
  });
});
