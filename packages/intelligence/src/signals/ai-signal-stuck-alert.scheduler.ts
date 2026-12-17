import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { MINUTE_MS } from '@personal-os/contracts';
import { PrismaService } from '@personal-os/database';

/** Una señal ROUTED más vieja que esto sin consumo ya debería haberse entregado. */
export const STUCK_SIGNAL_MIN_AGE_MINUTES = 15;

/** Aviso cuando hay más señales atascadas que este umbral. */
export const STUCK_SIGNAL_ALERT_THRESHOLD = 10;

type StuckSignalCountRow = { count: number };

/**
 * Detecta señales que nunca llegaron al consumidor, aunque el outbox haya
 * perdido sus eventos o Redis siga caído. Las que esperan revisión humana
 * tienen `payload.consumption` y no cuentan como atascadas.
 */
@Injectable()
export class AiSignalStuckAlertScheduler {
  private readonly logger = new Logger(AiSignalStuckAlertScheduler.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async checkStuckSignals(): Promise<void> {
    const cutoff = new Date(
      Date.now() - STUCK_SIGNAL_MIN_AGE_MINUTES * MINUTE_MS,
    );
    const rows = await this.prisma.$queryRaw<StuckSignalCountRow[]>`
      SELECT COUNT(*)::int AS "count"
      FROM ai_signals
      WHERE status = 'ROUTED'
        AND detected_at < ${cutoff}
        AND (payload->'consumption') IS NULL
    `;
    const stuckSignals = rows[0]?.count ?? 0;
    if (stuckSignals <= STUCK_SIGNAL_ALERT_THRESHOLD) {
      return;
    }
    this.logger.error(
      {
        stuckSignals,
        threshold: STUCK_SIGNAL_ALERT_THRESHOLD,
        minAgeMinutes: STUCK_SIGNAL_MIN_AGE_MINUTES,
      },
      'ai.signal.routed stuck signals above threshold',
    );
  }
}
