import { BadRequestException } from '@nestjs/common';
import {
  AiCostReportService,
  resolveAiCostRange,
  summarizeAiCostReport,
} from './ai-cost-report.service';

const RANGE = {
  from: '2026-11-01',
  to: '2026-11-30',
  requestedFrom: '2026-11-01',
  days: 30,
  retentionDays: 90,
  truncated: false,
};

const BY_USER = [
  {
    userId: 'u1',
    calls: 3,
    failedCalls: 1,
    inputTokens: '1000',
    outputTokens: '200',
    costUsd: '0.000300',
    unknownCostCalls: 1,
  },
  {
    userId: 'u2',
    calls: 1,
    failedCalls: 0,
    inputTokens: '500',
    outputTokens: '100',
    costUsd: '0.000100',
    unknownCostCalls: 0,
  },
];

const BY_TASK = [
  {
    task: 'AI_CHAT',
    calls: 2,
    failedCalls: 1,
    inputTokens: '900',
    outputTokens: '200',
    costUsd: '0.000250',
    unknownCostCalls: 0,
  },
  {
    task: 'EMAIL_CLASSIFICATION',
    calls: 2,
    failedCalls: 0,
    inputTokens: '600',
    outputTokens: '100',
    costUsd: '0.000150',
    unknownCostCalls: 1,
  },
];

const BY_CONVERSATION = [
  {
    userId: 'u1',
    conversationId: 'c1',
    calls: 2,
    failedCalls: 1,
    inputTokens: '800',
    outputTokens: '150',
    costUsd: '0.000200',
    unknownCostCalls: 0,
  },
  {
    userId: 'u1',
    conversationId: 'c2',
    calls: 1,
    failedCalls: 0,
    inputTokens: '200',
    outputTokens: '50',
    costUsd: '0.000100',
    unknownCostCalls: 1,
  },
];

describe('resolveAiCostRange', () => {
  const now = new Date('2026-12-09T12:00:00.000Z');

  it('counts the days of a valid range', () => {
    expect(
      resolveAiCostRange({ from: '2026-11-01', to: '2026-11-30', now }),
    ).toMatchObject({
      from: '2026-11-01',
      to: '2026-11-30',
      requestedFrom: '2026-11-01',
      days: 30,
      retentionDays: 90,
      truncated: false,
    });
  });

  it('rejects an invalid calendar date', () => {
    expect(() =>
      resolveAiCostRange({ from: '2026-02-31', to: '2026-11-30', now }),
    ).toThrow(BadRequestException);
  });

  it('rejects an inverted range', () => {
    expect(() =>
      resolveAiCostRange({ from: '2026-11-30', to: '2026-11-01', now }),
    ).toThrow(BadRequestException);
  });

  it('rejects a range that ends before the retention window', () => {
    expect(() =>
      resolveAiCostRange({ from: '2025-01-01', to: '2025-01-31', now }),
    ).toThrow(/retención de 90 días/);
  });

  it('clamps a range that starts before the retention window', () => {
    expect(
      resolveAiCostRange({ from: '2026-01-01', to: '2026-11-30', now }),
    ).toMatchObject({
      from: '2026-09-10',
      requestedFrom: '2026-01-01',
      truncated: true,
      days: 82,
    });
  });
});

describe('summarizeAiCostReport', () => {
  it('sums the tasks into the total and counts the calls without cost', () => {
    const report = summarizeAiCostReport({
      range: RANGE,
      byUserRows: BY_USER,
      byTaskRows: BY_TASK,
      byConversationRows: BY_CONVERSATION,
    });

    expect(report.totals).toMatchObject({
      calls: 4,
      failedCalls: 1,
      inputTokens: 1_500,
      outputTokens: 300,
      costUsd: 0.0004,
      unknownCostCalls: 1,
      averageDailyCostUsd: 0.000013,
      averageDailyCostPerUserUsd: 0.000007,
    });
    expect(report.byTask).toEqual([
      expect.objectContaining({ task: 'AI_CHAT', costUsd: 0.00025 }),
      expect.objectContaining({
        task: 'EMAIL_CLASSIFICATION',
        costUsd: 0.00015,
        unknownCostCalls: 1,
      }),
    ]);
  });

  it('gives each user and conversation its own bucket', () => {
    const report = summarizeAiCostReport({
      range: RANGE,
      byUserRows: BY_USER,
      byTaskRows: BY_TASK,
      byConversationRows: BY_CONVERSATION,
    });

    expect(report.byUser).toEqual([
      expect.objectContaining({
        userId: 'u1',
        calls: 3,
        costUsd: 0.0003,
        averageDailyCostUsd: 0.00001,
      }),
      expect.objectContaining({
        userId: 'u2',
        calls: 1,
        costUsd: 0.0001,
      }),
    ]);
    expect(report.byConversation).toEqual([
      expect.objectContaining({
        userId: 'u1',
        conversationId: 'c1',
        calls: 2,
        costUsd: 0.0002,
      }),
      expect.objectContaining({
        userId: 'u1',
        conversationId: 'c2',
        calls: 1,
        costUsd: 0.0001,
      }),
    ]);
  });

  it('returns zero totals when the range has no calls', () => {
    const report = summarizeAiCostReport({
      range: RANGE,
      byUserRows: [],
      byTaskRows: [],
      byConversationRows: [],
    });

    expect(report.totals).toEqual({
      calls: 0,
      failedCalls: 0,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      unknownCostCalls: 0,
      averageDailyCostUsd: 0,
      averageDailyCostPerUserUsd: 0,
    });
    expect(report.byUser).toEqual([]);
    expect(report.byTask).toEqual([]);
    expect(report.byConversation).toEqual([]);
  });
});

describe('AiCostReportService', () => {
  it('queries the three groupings and assembles the report', async () => {
    const queryRaw = jest
      .fn()
      .mockResolvedValueOnce(BY_USER)
      .mockResolvedValueOnce(BY_TASK)
      .mockResolvedValueOnce(BY_CONVERSATION);
    const service = new AiCostReportService({
      $queryRaw: queryRaw,
    });

    const report = await service.getReport({
      from: '2026-11-01',
      to: '2026-11-30',
      now: new Date('2026-12-09T12:00:00.000Z'),
    });

    expect(queryRaw).toHaveBeenCalledTimes(3);
    expect(report.range.days).toBe(30);
    expect(report.totals.costUsd).toBe(0.0004);
    expect(report.byUser).toHaveLength(2);
    expect(report.byTask).toHaveLength(2);
    expect(report.byConversation).toHaveLength(2);
  });
});
