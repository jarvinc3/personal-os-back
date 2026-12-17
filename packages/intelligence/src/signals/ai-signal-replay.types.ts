export const AI_SIGNAL_REPLAY_DEFAULT_BATCH_SIZE = 20;
export const AI_SIGNAL_REPLAY_MAX_BATCH_SIZE = 100;

export const AI_SIGNAL_REPLAY_STATUS_VALUES = [
  'CANDIDATE',
  'IMPORTED',
  'DUPLICATE',
  'REVIEW_REQUIRED',
  'SKIPPED',
  'ERROR',
] as const;

export type AiSignalReplayStatus =
  (typeof AI_SIGNAL_REPLAY_STATUS_VALUES)[number];

export const AI_SIGNAL_REPLAY_REASON = {
  SIGNAL_ALREADY_CONSUMED: 'SIGNAL_ALREADY_CONSUMED',
  SIGNAL_NOT_ROUTED: 'SIGNAL_NOT_ROUTED',
} as const;

export type ReplayDeadEvent = {
  id: string;
  eventId: string;
  aggregateId: string;
  userId: string | null;
  createdAt: Date;
  lastError: string | null;
};

export type ReplaySignal = {
  id: string;
  userId: string;
  status: string;
  payload: unknown;
};

export type ReplayCandidate = {
  signal: ReplaySignal;
  events: readonly ReplayDeadEvent[];
};

export type ReplayOptions = {
  dryRun: boolean;
  userId?: string;
  from?: Date;
  to?: Date;
  limit: number;
  signalIds?: readonly string[];
};

export type ReplaySignalConsumption = {
  outcome: string | null;
  domainReferences: readonly { type: string; id: string }[];
};

export type AiSignalReplayItem = {
  signalId: string;
  userId: string;
  eventId: string | null;
  status: AiSignalReplayStatus;
  outcome: string | null;
  reason: string | null;
  transactionId: string | null;
  error: string | null;
};

export type AiSignalReplayCounts = {
  events: number;
  signals: number;
  imported: number;
  duplicate: number;
  reviewRequired: number;
  skipped: number;
  errors: number;
};

export type AiSignalReplayResult = {
  dryRun: boolean;
  filters: {
    userId: string | null;
    from: string | null;
    to: string | null;
    limit: number;
    signalIds: readonly string[] | null;
  };
  counts: AiSignalReplayCounts;
  results: AiSignalReplayItem[];
};

export type AiSignalReplayOutcomeCounts = {
  imported: number;
  duplicate: number;
  reviewRequired: number;
  skipped: number;
  errors: number;
};

export function aiSignalReplayCounts(
  items: readonly AiSignalReplayItem[],
): AiSignalReplayOutcomeCounts {
  const counts: AiSignalReplayOutcomeCounts = {
    imported: 0,
    duplicate: 0,
    reviewRequired: 0,
    skipped: 0,
    errors: 0,
  };
  for (const item of items) {
    switch (item.status) {
      case 'IMPORTED':
        counts.imported += 1;
        break;
      case 'DUPLICATE':
        counts.duplicate += 1;
        break;
      case 'REVIEW_REQUIRED':
        counts.reviewRequired += 1;
        break;
      case 'SKIPPED':
        counts.skipped += 1;
        break;
      case 'ERROR':
        counts.errors += 1;
        break;
      case 'CANDIDATE':
        break;
      default: {
        const unhandled: never = item.status;
        throw new Error(`Unhandled replay status: ${String(unhandled)}`);
      }
    }
  }
  return counts;
}

export type ReplayOutcome =
  'APPLIED' | 'ALREADY_APPLIED' | 'REVIEW_REQUIRED' | 'REJECTED';

export function replayStatusForOutcome(
  outcome: ReplayOutcome,
): AiSignalReplayStatus {
  switch (outcome) {
    case 'APPLIED':
      return 'IMPORTED';
    case 'ALREADY_APPLIED':
      return 'DUPLICATE';
    case 'REVIEW_REQUIRED':
      return 'REVIEW_REQUIRED';
    case 'REJECTED':
      return 'SKIPPED';
    default: {
      const unhandled: never = outcome;
      throw new Error(`Unhandled replay outcome: ${String(unhandled)}`);
    }
  }
}

/** Lee el consumo que dejó el router para reconocer señales ya importadas. */
export function readSignalConsumption(
  payload: unknown,
): ReplaySignalConsumption | null {
  if (!isRecord(payload)) {
    return null;
  }
  const consumption = payload.consumption;
  if (!isRecord(consumption)) {
    return null;
  }
  return {
    outcome:
      typeof consumption.outcome === 'string' ? consumption.outcome : null,
    domainReferences: readDomainReferences(consumption.domainReferences),
  };
}

function readDomainReferences(
  value: unknown,
): readonly { type: string; id: string }[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((entry) => {
    if (
      !isRecord(entry) ||
      typeof entry.type !== 'string' ||
      typeof entry.id !== 'string'
    ) {
      return [];
    }
    return [{ type: entry.type, id: entry.id }];
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
