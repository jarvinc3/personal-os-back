import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@personal-os/config';
import { PrismaService } from '@personal-os/database';
import {
  aiBudgetDayBounds,
  aiBudgetUsage,
  AI_BUDGET_USAGE_STATE,
  type AiBudgetUsage,
} from './ai-budget';

/** Lo que el resolver entrega: monto configurado y día del perfil. */
export type ResolvedAiBudget = {
  limitUsd: number;
  timezone: string | null;
  period: { from: Date; to: Date };
};

/**
 * Único punto que resuelve el presupuesto diario de un usuario. Hoy devuelve
 * el monto configurado; un plan futuro lo reemplaza sin tocar al freno, al
 * endpoint ni al orquestador.
 */
@Injectable()
export class AiBudgetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async resolveAiBudget({
    userId,
    now = new Date(),
  }: {
    userId: string;
    now?: Date;
  }): Promise<ResolvedAiBudget> {
    const limitUsd = this.config.get('AI_DAILY_COST_BUDGET_USD', {
      infer: true,
    });
    const timezone = await this.profileTimezone(userId);
    return {
      limitUsd,
      timezone,
      period: aiBudgetDayBounds({ now, timezone }),
    };
  }

  /** Suma el costo medido de todas las tareas de IA del día del usuario. */
  async getUsage({
    userId,
    now = new Date(),
  }: {
    userId: string;
    now?: Date;
  }): Promise<AiBudgetUsage> {
    const budget = await this.resolveAiBudget({ userId, now });
    const costAggregate = await this.prisma.aiInference.aggregate({
      where: {
        userId,
        createdAt: {
          gte: budget.period.from,
          lt: budget.period.to,
        },
      },
      _sum: { costUsd: true },
    });
    return aiBudgetUsage({
      costUsd: Number(costAggregate._sum.costUsd ?? 0),
      limitUsd: budget.limitUsd,
      resetAt: budget.period.to,
    });
  }

  /** El presupuesto agotado detiene las escrituras, no las lecturas. */
  async canWrite({
    userId,
    now = new Date(),
  }: {
    userId: string;
    now?: Date;
  }): Promise<boolean> {
    const usage = await this.getUsage({ userId, now });
    return usage.state !== AI_BUDGET_USAGE_STATE.EXHAUSTED;
  }

  /** Zona del perfil, la misma que usan las demás reglas diarias de la IA. */
  private async profileTimezone(userId: string): Promise<string | null> {
    const profile = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    return profile?.timezone ?? null;
  }
}
