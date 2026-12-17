import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@personal-os/database';
import { AI_SIGNAL_ROUTED_EVENT } from './ai-signal.constants';
import { AiSignalReplaySelector } from './ai-signal-replay.selector';
import {
  AI_SIGNAL_REPLAY_DEFAULT_BATCH_SIZE,
  AI_SIGNAL_REPLAY_REASON,
  aiSignalReplayCounts,
  readSignalConsumption,
  replayStatusForOutcome,
  type AiSignalReplayItem,
  type AiSignalReplayResult,
  type ReplayCandidate,
  type ReplayDeadEvent,
  type ReplayOptions,
} from './ai-signal-replay.types';
import { AiSignalRouter } from './ai-signal-router';

export type ReplayRoutedSignalsInput = {
  dryRun?: boolean;
  userId?: string;
  from?: string;
  to?: string;
  limit?: number;
  signalIds?: readonly string[];
};

/**
 * Reentrega señales atascadas por el mismo enrutador que usa el worker y cierra
 * sus eventos `ai.signal.routed` DEAD. No depende de Redis ni de la cola: el
 * replay debe poder recuperar movimientos incluso mientras la cola está caída.
 */
@Injectable()
export class AiSignalReplayService {
  private readonly logger = new Logger(AiSignalReplayService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly selector: AiSignalReplaySelector,
    private readonly router: AiSignalRouter,
  ) {}

  async replay(input: ReplayRoutedSignalsInput): Promise<AiSignalReplayResult> {
    const options = this.resolveOptions(input);
    const candidates = await this.selector.findCandidates(options);
    if (options.dryRun) {
      return this.buildDryRun(options, candidates);
    }
    const items: AiSignalReplayItem[] = [];
    for (const candidate of candidates) {
      items.push(await this.replayCandidate(candidate));
    }
    return this.buildResult(options, candidates, items);
  }

  private resolveOptions(input: ReplayRoutedSignalsInput): ReplayOptions {
    const from = input.from ? new Date(input.from) : undefined;
    const to = input.to ? new Date(input.to) : undefined;
    if (from && to && from > to) {
      throw new BadRequestException('from no puede ser posterior a to');
    }
    return {
      dryRun: input.dryRun ?? true,
      userId: input.userId,
      from,
      to,
      limit: input.limit ?? AI_SIGNAL_REPLAY_DEFAULT_BATCH_SIZE,
      signalIds: input.signalIds,
    };
  }

  private buildDryRun(
    options: ReplayOptions,
    candidates: readonly ReplayCandidate[],
  ): AiSignalReplayResult {
    const recoverable = candidates.filter(
      (candidate) => candidate.signal.status === 'ROUTED',
    );
    const items = recoverable.map((candidate) => ({
      signalId: candidate.signal.id,
      userId: candidate.signal.userId,
      eventId: candidate.events[0]?.eventId ?? null,
      status: 'CANDIDATE' as const,
      outcome: null,
      reason: null,
      transactionId: null,
      error: null,
    }));
    return {
      dryRun: true,
      filters: this.echoFilters(options),
      counts: {
        events: countEvents(recoverable),
        signals: recoverable.length,
        imported: 0,
        duplicate: 0,
        reviewRequired: 0,
        skipped: 0,
        errors: 0,
      },
      results: items,
    };
  }

  private buildResult(
    options: ReplayOptions,
    candidates: readonly ReplayCandidate[],
    items: readonly AiSignalReplayItem[],
  ): AiSignalReplayResult {
    return {
      dryRun: false,
      filters: this.echoFilters(options),
      counts: {
        events: countEvents(candidates),
        signals: items.length,
        ...aiSignalReplayCounts(items),
      },
      results: [...items],
    };
  }

  private echoFilters(options: ReplayOptions): AiSignalReplayResult['filters'] {
    return {
      userId: options.userId ?? null,
      from: options.from?.toISOString() ?? null,
      to: options.to?.toISOString() ?? null,
      limit: options.limit,
      signalIds: options.signalIds ? [...options.signalIds] : null,
    };
  }

  private async replayCandidate(
    candidate: ReplayCandidate,
  ): Promise<AiSignalReplayItem> {
    const { signal, events } = candidate;
    const identity = {
      signalId: signal.id,
      userId: signal.userId,
      eventId: events[0]?.eventId ?? null,
    };
    if (signal.status === 'CONSUMED') {
      await this.completeDeadEvents(events);
      const consumption = readSignalConsumption(signal.payload);
      return {
        ...identity,
        status: 'DUPLICATE',
        outcome: consumption?.outcome ?? null,
        reason: AI_SIGNAL_REPLAY_REASON.SIGNAL_ALREADY_CONSUMED,
        transactionId: firstReferenceId(consumption?.domainReferences ?? []),
        error: null,
      };
    }
    if (signal.status !== 'ROUTED') {
      return {
        ...identity,
        status: 'SKIPPED',
        outcome: null,
        reason: AI_SIGNAL_REPLAY_REASON.SIGNAL_NOT_ROUTED,
        transactionId: null,
        error: null,
      };
    }
    try {
      const route = await this.router.route({
        signalId: signal.id,
        userId: signal.userId,
      });
      await this.completeDeadEvents(events);
      if (!route.routed) {
        return {
          ...identity,
          status: 'SKIPPED',
          outcome: null,
          reason: AI_SIGNAL_REPLAY_REASON.SIGNAL_NOT_ROUTED,
          transactionId: null,
          error: null,
        };
      }
      return {
        ...identity,
        status: replayStatusForOutcome(route.outcome),
        outcome: route.outcome,
        reason: route.reason,
        transactionId: firstReferenceId(route.domainReferences),
        error: null,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        { signalId: signal.id, userId: signal.userId, error: message },
        'Signal replay failed',
      );
      return {
        ...identity,
        status: 'ERROR',
        outcome: null,
        reason: null,
        transactionId: null,
        error: message.slice(0, 500),
      };
    }
  }

  private async completeDeadEvents(
    events: readonly ReplayDeadEvent[],
  ): Promise<void> {
    if (events.length === 0) {
      return;
    }
    await this.prisma.domainEventOutbox.updateMany({
      where: {
        id: { in: events.map(({ id }) => id) },
        eventName: AI_SIGNAL_ROUTED_EVENT,
        status: 'DEAD',
      },
      data: {
        status: 'COMPLETED',
        processedAt: new Date(),
        lastError: null,
        claimedAt: null,
      },
    });
  }
}

function countEvents(candidates: readonly ReplayCandidate[]): number {
  return candidates.reduce((total, candidate) => {
    return total + candidate.events.length;
  }, 0);
}

function firstReferenceId(
  references: readonly { type: string; id: string }[],
): string | null {
  return references[0]?.id ?? null;
}
