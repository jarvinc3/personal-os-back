import { Injectable } from '@nestjs/common';
import { Prisma, PrismaService } from '@personal-os/database';
import { AI_SIGNAL_ROUTED_EVENT } from './ai-signal.constants';
import type {
  ReplayCandidate,
  ReplayDeadEvent,
  ReplayOptions,
  ReplaySignal,
} from './ai-signal-replay.types';

const REPLAY_SIGNAL_SELECT = {
  id: true,
  userId: true,
  status: true,
  payload: true,
} satisfies Prisma.AiSignalSelect;

type ReplaySignalRow = Prisma.AiSignalGetPayload<{
  select: typeof REPLAY_SIGNAL_SELECT;
}>;

type DeadOutboxRow = Prisma.DomainEventOutboxGetPayload<{
  select: typeof DEAD_OUTBOX_SELECT;
}>;

const DEAD_OUTBOX_SELECT = {
  id: true,
  eventId: true,
  aggregateId: true,
  userId: true,
  createdAt: true,
  lastError: true,
} satisfies Prisma.DomainEventOutboxSelect;

/** Acota la consulta y agrupa cada señal con sus eventos `ai.signal.routed` DEAD. */
@Injectable()
export class AiSignalReplaySelector {
  constructor(private readonly prisma: PrismaService) {}

  async findCandidates(options: ReplayOptions): Promise<ReplayCandidate[]> {
    if (options.signalIds) {
      return this.findExplicitCandidates(options);
    }
    const signalIds = await this.findStuckSignalIds(options);
    if (signalIds.length === 0) {
      return [];
    }
    const signals = await this.findSignalsByIds(signalIds);
    const routedIds = new Set(
      signals
        .filter((signal) => signal.status === 'ROUTED')
        .map(({ id }) => id),
    );
    const orderedSignals = signalIds
      .map((id) => signals.find((signal) => signal.id === id))
      .filter(
        (signal): signal is ReplaySignalRow =>
          signal !== undefined && routedIds.has(signal.id),
      );
    return this.attachDeadEvents(orderedSignals);
  }

  private async findExplicitCandidates(
    options: ReplayOptions,
  ): Promise<ReplayCandidate[]> {
    const ids = [...new Set(options.signalIds ?? [])];
    if (ids.length === 0) {
      return [];
    }
    const signals = await this.prisma.aiSignal.findMany({
      where: {
        id: { in: ids },
        ...(options.userId ? { userId: options.userId } : {}),
        ...(options.from || options.to
          ? {
              detectedAt: {
                ...(options.from ? { gte: options.from } : {}),
                ...(options.to ? { lte: options.to } : {}),
              },
            }
          : {}),
      },
      select: REPLAY_SIGNAL_SELECT,
      orderBy: [{ detectedAt: 'asc' }, { id: 'asc' }],
    });
    return this.attachDeadEvents(signals);
  }

  private async findStuckSignalIds(options: ReplayOptions): Promise<string[]> {
    const conditions: Prisma.Sql[] = [
      Prisma.sql`s.status = 'ROUTED'`,
      Prisma.sql`EXISTS (
        SELECT 1
        FROM domain_event_outbox o
        WHERE o.event_name = ${AI_SIGNAL_ROUTED_EVENT}
          AND o.status = 'DEAD'
          AND o.aggregate_id = s.id
          AND o.user_id IS NOT DISTINCT FROM s.user_id
      )`,
    ];
    if (options.userId) {
      conditions.push(Prisma.sql`s.user_id = ${options.userId}`);
    }
    if (options.from) {
      conditions.push(Prisma.sql`s.detected_at >= ${options.from}`);
    }
    if (options.to) {
      conditions.push(Prisma.sql`s.detected_at <= ${options.to}`);
    }
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`
        SELECT s.id
        FROM ai_signals s
        WHERE ${Prisma.join(conditions, ' AND ')}
        ORDER BY s.detected_at ASC, s.id ASC
        LIMIT ${options.limit}
      `,
    );
    return rows.map((row) => row.id);
  }

  private findSignalsByIds(
    signalIds: readonly string[],
  ): Promise<ReplaySignalRow[]> {
    return this.prisma.aiSignal.findMany({
      where: { id: { in: [...signalIds] } },
      select: REPLAY_SIGNAL_SELECT,
    });
  }

  private async attachDeadEvents(
    signals: readonly ReplaySignalRow[],
  ): Promise<ReplayCandidate[]> {
    if (signals.length === 0) {
      return [];
    }
    const events = await this.findDeadEvents(signals.map(({ id }) => id));
    return signals.map((signal) => ({
      signal: toReplaySignal(signal),
      events: events
        .filter((event) => event.aggregateId === signal.id)
        .map(toReplayDeadEvent),
    }));
  }

  private findDeadEvents(
    signalIds: readonly string[],
  ): Promise<DeadOutboxRow[]> {
    return this.prisma.domainEventOutbox.findMany({
      where: {
        eventName: AI_SIGNAL_ROUTED_EVENT,
        status: 'DEAD',
        aggregateId: { in: [...signalIds] },
      },
      select: DEAD_OUTBOX_SELECT,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }
}

function toReplaySignal(row: ReplaySignalRow): ReplaySignal {
  return {
    id: row.id,
    userId: row.userId,
    status: row.status,
    payload: row.payload,
  };
}

function toReplayDeadEvent(row: DeadOutboxRow): ReplayDeadEvent {
  return {
    id: row.id,
    eventId: row.eventId,
    aggregateId: row.aggregateId,
    userId: row.userId,
    createdAt: row.createdAt,
    lastError: row.lastError,
  };
}
