import { AiBudgetService } from './ai-budget.service';
import { AI_BUDGET_USAGE_STATE } from './ai-budget';

const NOW = new Date('2026-12-08T15:00:00.000Z');

function setup({
  limit = 1,
  timezone = 'America/Santo_Domingo',
  costUsd = 0,
}: {
  limit?: number;
  timezone?: string | null;
  costUsd?: number;
} = {}) {
  const config = {
    get: jest.fn().mockReturnValue(limit),
  };
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue({ timezone }),
    },
    aiInference: {
      aggregate: jest.fn().mockResolvedValue({ _sum: { costUsd } }),
    },
  };
  const service = new AiBudgetService(prisma as never, config as never);
  return { service, config, prisma };
}

describe('AiBudgetService', () => {
  it('resuelve el monto configurado y el día del perfil', async () => {
    const { service, config, prisma } = setup({ limit: 2.5 });

    await expect(
      service.resolveAiBudget({ userId: 'user-1', now: NOW }),
    ).resolves.toEqual({
      limitUsd: 2.5,
      timezone: 'America/Santo_Domingo',
      period: {
        from: new Date('2026-12-08T04:00:00.000Z'),
        to: new Date('2026-12-09T04:00:00.000Z'),
      },
    });
    expect(config.get).toHaveBeenCalledWith('AI_DAILY_COST_BUDGET_USD', {
      infer: true,
    });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: { timezone: true },
    });
  });

  it('suma el costo medido del día del usuario', async () => {
    const { service, prisma } = setup({ costUsd: 0.74 });

    await expect(
      service.getUsage({ userId: 'user-1', now: NOW }),
    ).resolves.toEqual({
      usedPercent: 74,
      remainingPercent: 26,
      state: AI_BUDGET_USAGE_STATE.NORMAL,
      resetAt: '2026-12-09T04:00:00.000Z',
    });
    expect(prisma.aiInference.aggregate).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        createdAt: {
          gte: new Date('2026-12-08T04:00:00.000Z'),
          lt: new Date('2026-12-09T04:00:00.000Z'),
        },
      },
      _sum: { costUsd: true },
    });
  });

  it('sin zona en el perfil cuenta el día en UTC', async () => {
    const { service, prisma } = setup({ timezone: null });

    await service.getUsage({ userId: 'user-1', now: NOW });

    expect(prisma.aiInference.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          createdAt: {
            gte: new Date('2026-12-08T00:00:00.000Z'),
            lt: new Date('2026-12-09T00:00:00.000Z'),
          },
        }),
      }),
    );
  });

  it('permite escribir en aviso y bloquea al agotarse', async () => {
    const warning = setup({ costUsd: 0.8 });
    const exhausted = setup({ costUsd: 1 });

    await expect(
      warning.service.canWrite({ userId: 'user-1', now: NOW }),
    ).resolves.toBe(true);
    await expect(
      exhausted.service.canWrite({ userId: 'user-1', now: NOW }),
    ).resolves.toBe(false);
  });

  it('refleja un cambio de configuración sin tocar código', async () => {
    const { service, config } = setup({ limit: 1 });
    config.get.mockReturnValueOnce(1).mockReturnValueOnce(3);

    const first = await service.resolveAiBudget({
      userId: 'user-1',
      now: NOW,
    });
    const second = await service.resolveAiBudget({
      userId: 'user-1',
      now: NOW,
    });

    expect(first.limitUsd).toBe(1);
    expect(second.limitUsd).toBe(3);
  });
});
