import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '@personal-os/database';
import { REVIEW_TARGET_TYPE } from '../evidence/email-evidence.constants';
import { purgeableRawBodyFilter } from './ai-email-retention';

@Injectable()
export class AiEmailRetentionScheduler {
  private readonly logger = new Logger(AiEmailRetentionScheduler.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async purgeExpiredRawContent(now = new Date()): Promise<number> {
    const reviewedMessageIds = await this.reviewedMessageIds();
    const result = await this.prisma.aiEmailMessageContent.updateMany({
      where: purgeableRawBodyFilter({ now, reviewedMessageIds }),
      data: { rawBody: null, retentionExpiresAt: null },
    });
    if (result.count) {
      this.logger.log(
        `Purged raw content from ${result.count} AI email messages`,
      );
    }
    return result.count;
  }

  private async reviewedMessageIds(): Promise<string[]> {
    const verifications = await this.prisma.aiHumanVerification.findMany({
      where: { targetType: REVIEW_TARGET_TYPE, targetId: { not: null } },
      select: { targetId: true },
      distinct: ['targetId'],
    });
    return verifications.flatMap(({ targetId }) =>
      targetId ? [targetId] : [],
    );
  }
}
