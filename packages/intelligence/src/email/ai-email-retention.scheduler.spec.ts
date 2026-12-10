import { AiEmailRetentionScheduler } from './ai-email-retention.scheduler';
import { rawBodyRetentionCutoff } from './ai-email-retention';

function setup() {
  const findMany = jest.fn();
  const updateMany = jest.fn().mockResolvedValue({ count: 0 });
  const prisma = {
    aiHumanVerification: { findMany },
    aiEmailMessageContent: { updateMany },
  };
  const scheduler = new AiEmailRetentionScheduler(prisma);
  return { scheduler, findMany, updateMany };
}

describe('AiEmailRetentionScheduler', () => {
  const now = new Date('2026-12-09T02:00:00.000Z');

  it('purga lo importado hace más de 7 días que no está en revisión', async () => {
    const { scheduler, findMany, updateMany } = setup();
    findMany.mockResolvedValue([
      { targetId: 'message-1' },
      { targetId: 'message-2' },
    ]);
    updateMany.mockResolvedValue({ count: 2 });

    await expect(scheduler.purgeExpiredRawContent(now)).resolves.toBe(2);

    expect(findMany).toHaveBeenCalledWith({
      where: { targetType: 'EMAIL_MESSAGE', targetId: { not: null } },
      select: { targetId: true },
      distinct: ['targetId'],
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        rawBody: { not: null },
        message: {
          createdAt: { lte: rawBodyRetentionCutoff(now) },
          NOT: {
            processingStatus: { notIn: ['PROCESSED', 'DISCARDED'] },
            id: { notIn: ['message-1', 'message-2'] },
          },
        },
      },
      data: { rawBody: null, retentionExpiresAt: null },
    });
  });

  it('conserva lo pendiente de revisión y lo que aún no cumple 7 días', async () => {
    const { scheduler, findMany, updateMany } = setup();
    findMany.mockResolvedValue([{ targetId: 'message-1' }]);

    await scheduler.purgeExpiredRawContent(now);

    const [{ where }] = updateMany.mock.calls[0] as [
      { where: { message: { NOT: { id: { notIn: string[] } } } } },
    ];
    expect(where.message.NOT.id).toEqual({ notIn: ['message-1'] });
  });

  it('sin verificaciones no excluye ningún correo por revisión', async () => {
    const { scheduler, findMany, updateMany } = setup();
    findMany.mockResolvedValue([]);

    await scheduler.purgeExpiredRawContent(now);

    const [{ where }] = updateMany.mock.calls[0] as [
      { where: { message: { NOT: Record<string, unknown> } } },
    ];
    expect(where.message.NOT).toEqual({
      processingStatus: { notIn: ['PROCESSED', 'DISCARDED'] },
    });
  });

  it('no borra nada si la tabla ya está vacía', async () => {
    const { scheduler, findMany, updateMany } = setup();
    findMany.mockResolvedValue([]);

    await expect(scheduler.purgeExpiredRawContent(now)).resolves.toBe(0);
    expect(updateMany).toHaveBeenCalledTimes(1);
  });
});
