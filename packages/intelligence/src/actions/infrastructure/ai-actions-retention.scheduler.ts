import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  ACTION_RETENTION_MONTHS,
  actionRetentionCutoff,
  groupActionsForRedaction,
  type AiActionRedactionSource,
} from '../application/ai-action-retention';
import { AiActionsRepository } from './ai-actions.repository';

const REDACT_BATCH_SIZE = 500;

/**
 * Trabajo diario de retención de acciones. Es idempotente: la marca
 * `redacted_at` deja fuera lo ya resumido y una segunda corrida no cambia nada.
 */
@Injectable()
export class AiActionsRetentionScheduler {
  private readonly logger = new Logger(AiActionsRetentionScheduler.name);

  constructor(private readonly actions: AiActionsRepository) {}

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async redactExpired(now = new Date()): Promise<number> {
    const cutoff = actionRetentionCutoff(now);
    let redacted = 0;
    for (;;) {
      const batch = await this.actions.listPendingRedaction({
        cutoff,
        take: REDACT_BATCH_SIZE,
      });
      if (batch.length === 0) {
        break;
      }
      const changed = await this.redactBatch(batch, now);
      redacted += changed;
      // Sin cambios no hay progreso: otra corrida ya las resumió.
      if (changed === 0 || batch.length < REDACT_BATCH_SIZE) {
        break;
      }
    }
    if (redacted > 0) {
      this.logger.log(
        `Redacted ${redacted} AI actions older than ${ACTION_RETENTION_MONTHS} months`,
      );
    }
    return redacted;
  }

  private async redactBatch(
    batch: readonly AiActionRedactionSource[],
    redactedAt: Date,
  ): Promise<number> {
    let changed = 0;
    for (const group of groupActionsForRedaction(batch)) {
      changed += await this.actions.redactSummary({
        ids: group.ids,
        summary: group.summary,
        redactedAt,
      });
    }
    return changed;
  }
}
