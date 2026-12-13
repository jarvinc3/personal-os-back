import { BadRequestException, Injectable } from '@nestjs/common';
import { DAY_MS } from '@personal-os/contracts';
import { Prisma, PrismaService } from '@personal-os/database';
import { AI_INFERENCE_RETENTION_DAYS } from '../retention';
const CHAT_SOURCE_TYPE = 'AI_CONVERSATION';

/** Columnas de uso y costo que comparten las tres agrupaciones. */
const COST_AGGREGATES = Prisma.sql`
  COUNT(*)::int AS "calls",
  COUNT(*) FILTER (WHERE status = 'FAILED')::int AS "failedCalls",
  COALESCE(SUM(input_tokens), 0)::text AS "inputTokens",
  COALESCE(SUM(output_tokens), 0)::text AS "outputTokens",
  COALESCE(SUM(cost_usd), 0)::text AS "costUsd",
  COUNT(*) FILTER (WHERE cost_usd IS NULL)::int AS "unknownCostCalls"
`;

export type AiCostBucket = {
  calls: number;
  failedCalls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  unknownCostCalls: number;
};

export type AiCostUserGroup = AiCostBucket & {
  userId: string;
  averageDailyCostUsd: number;
};

export type AiCostTaskGroup = AiCostBucket & {
  task: string;
};

export type AiCostConversationGroup = AiCostBucket & {
  userId: string;
  conversationId: string;
};

export type AiCostRange = {
  from: string;
  to: string;
  requestedFrom: string;
  days: number;
  retentionDays: number;
  truncated: boolean;
};

export type AiCostReport = {
  range: AiCostRange;
  totals: AiCostBucket & {
    averageDailyCostUsd: number;
    averageDailyCostPerUserUsd: number;
  };
  byUser: AiCostUserGroup[];
  byTask: AiCostTaskGroup[];
  byConversation: AiCostConversationGroup[];
};

type AggregateMetrics = {
  calls: number;
  failedCalls: number;
  inputTokens: string;
  outputTokens: string;
  costUsd: string;
  unknownCostCalls: number;
};

type UserAggregateRow = AggregateMetrics & { userId: string };
type TaskAggregateRow = AggregateMetrics & { task: string };
type ConversationAggregateRow = AggregateMetrics & {
  userId: string;
  conversationId: string;
};

export type ResolvedRange = AiCostRange & {
  fromInstant: Date;
  toExclusive: Date;
};

function costRangeFilter(range: ResolvedRange): Prisma.Sql {
  return Prisma.sql`created_at >= ${range.fromInstant} AND created_at < ${range.toExclusive}`;
}

function startOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function addDays(date: Date, days: number): Date {
  const nextDay = new Date(date);
  nextDay.setUTCDate(nextDay.getUTCDate() + days);
  return nextDay;
}

function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseDateOnly(value: string, field: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || formatDateOnly(date) !== value) {
    throw new BadRequestException(`${field} must be a valid date YYYY-MM-DD`);
  }
  return date;
}

function roundCost(value: number): number {
  return Number(value.toFixed(6));
}

function bucketFromRow(row: AggregateMetrics): AiCostBucket {
  return {
    calls: Number(row.calls),
    failedCalls: Number(row.failedCalls),
    inputTokens: Number(row.inputTokens),
    outputTokens: Number(row.outputTokens),
    costUsd: roundCost(Number(row.costUsd)),
    unknownCostCalls: Number(row.unknownCostCalls),
  };
}

const EMPTY_BUCKET: AiCostBucket = {
  calls: 0,
  failedCalls: 0,
  inputTokens: 0,
  outputTokens: 0,
  costUsd: 0,
  unknownCostCalls: 0,
};

function sumBuckets(buckets: readonly AiCostBucket[]): AiCostBucket {
  return buckets.reduce(
    (total, bucket) => ({
      calls: total.calls + bucket.calls,
      failedCalls: total.failedCalls + bucket.failedCalls,
      inputTokens: total.inputTokens + bucket.inputTokens,
      outputTokens: total.outputTokens + bucket.outputTokens,
      costUsd: roundCost(total.costUsd + bucket.costUsd),
      unknownCostCalls: total.unknownCostCalls + bucket.unknownCostCalls,
    }),
    EMPTY_BUCKET,
  );
}

function averageDailyCost(costUsd: number, days: number): number {
  return days > 0 ? roundCost(costUsd / days) : 0;
}

/**
 * Recorta el rango pedido a la retención de `ai_inferences`. Si todo el rango
 * quedó fuera, falla en vez de devolver ceros que parezcan una medición.
 */
export function resolveAiCostRange({
  from,
  to,
  now,
}: {
  from: string;
  to: string;
  now: Date;
}): ResolvedRange {
  const fromDate = parseDateOnly(from, 'from');
  const toDate = parseDateOnly(to, 'to');
  if (fromDate > toDate) {
    throw new BadRequestException('from must be before or equal to to');
  }

  const toExclusive = addDays(toDate, 1);
  const retentionStart = new Date(
    now.getTime() - AI_INFERENCE_RETENTION_DAYS * DAY_MS,
  );
  if (toExclusive <= retentionStart) {
    throw new BadRequestException(
      `El rango debe terminar dentro de la retención de ${AI_INFERENCE_RETENTION_DAYS} días de ai_inferences`,
    );
  }

  const effectiveFrom =
    fromDate < retentionStart ? startOfUtcDay(retentionStart) : fromDate;
  const days = Math.max(
    1,
    Math.round((toExclusive.getTime() - effectiveFrom.getTime()) / DAY_MS),
  );
  return {
    from: formatDateOnly(effectiveFrom),
    to,
    requestedFrom: from,
    days,
    retentionDays: AI_INFERENCE_RETENTION_DAYS,
    truncated: effectiveFrom.getTime() !== fromDate.getTime(),
    fromInstant: effectiveFrom,
    toExclusive,
  };
}

/** Arma el informe a partir de las filas agregadas por la base. */
export function summarizeAiCostReport({
  range,
  byUserRows,
  byTaskRows,
  byConversationRows,
}: {
  range: AiCostRange;
  byUserRows: readonly UserAggregateRow[];
  byTaskRows: readonly TaskAggregateRow[];
  byConversationRows: readonly ConversationAggregateRow[];
}): AiCostReport {
  const byUser = byUserRows
    .map((row) => {
      const bucket = bucketFromRow(row);
      return {
        userId: row.userId,
        ...bucket,
        averageDailyCostUsd: averageDailyCost(bucket.costUsd, range.days),
      };
    })
    .sort((first, second) => second.costUsd - first.costUsd);
  const byTask = byTaskRows
    .map((row) => ({
      task: row.task,
      ...bucketFromRow(row),
    }))
    .sort((first, second) => second.costUsd - first.costUsd);
  const byConversation = byConversationRows
    .map((row) => ({
      userId: row.userId,
      conversationId: row.conversationId,
      ...bucketFromRow(row),
    }))
    .sort((first, second) => second.costUsd - first.costUsd);
  const totals = sumBuckets(byTask);
  const activeUsers = byUser.length;

  return {
    range,
    totals: {
      ...totals,
      averageDailyCostUsd: averageDailyCost(totals.costUsd, range.days),
      averageDailyCostPerUserUsd:
        activeUsers > 0
          ? averageDailyCost(totals.costUsd / activeUsers, range.days)
          : 0,
    },
    byUser,
    byTask,
    byConversation,
  };
}

/**
 * Las tres agrupaciones del informe comparten el filtro por `created_at`.
 * Se declaran fuera del servicio para que la prueba de integración explique el
 * mismo SQL que corre en producción.
 */
export function aiCostUserRowsQuery(range: ResolvedRange): Prisma.Sql {
  return Prisma.sql`
      SELECT user_id AS "userId", ${COST_AGGREGATES}
      FROM ai_inferences
      WHERE ${costRangeFilter(range)}
      GROUP BY user_id
      ORDER BY SUM(cost_usd) DESC NULLS LAST, user_id
    `;
}

export function aiCostTaskRowsQuery(range: ResolvedRange): Prisma.Sql {
  return Prisma.sql`
      SELECT task, ${COST_AGGREGATES}
      FROM ai_inferences
      WHERE ${costRangeFilter(range)}
      GROUP BY task
      ORDER BY SUM(cost_usd) DESC NULLS LAST, task
    `;
}

export function aiCostConversationRowsQuery(range: ResolvedRange): Prisma.Sql {
  return Prisma.sql`
      SELECT user_id AS "userId", source_id AS "conversationId", ${COST_AGGREGATES}
      FROM ai_inferences
      WHERE ${costRangeFilter(range)}
        AND source_type = ${CHAT_SOURCE_TYPE}
        AND source_id IS NOT NULL
      GROUP BY user_id, source_id
      ORDER BY SUM(cost_usd) DESC NULLS LAST, user_id, source_id
    `;
}

@Injectable()
export class AiCostReportService {
  constructor(private readonly prisma: PrismaService) {}

  async getReport({
    from,
    to,
    now = new Date(),
  }: {
    from: string;
    to: string;
    now?: Date;
  }): Promise<AiCostReport> {
    const range = resolveAiCostRange({ from, to, now });
    const [byUserRows, byTaskRows, byConversationRows] = await Promise.all([
      this.prisma.$queryRaw<UserAggregateRow[]>(aiCostUserRowsQuery(range)),
      this.prisma.$queryRaw<TaskAggregateRow[]>(aiCostTaskRowsQuery(range)),
      this.prisma.$queryRaw<ConversationAggregateRow[]>(
        aiCostConversationRowsQuery(range),
      ),
    ]);

    return summarizeAiCostReport({
      range,
      byUserRows,
      byTaskRows,
      byConversationRows,
    });
  }
}
