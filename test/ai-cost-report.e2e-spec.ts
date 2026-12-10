import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { PrismaService } from '@personal-os/database';
import { applyE2eTestOverrides } from './helpers/e2e-test.providers';
import { createTestJwt } from './helpers/jwt.helper';
import { createPrismaMock, type PrismaMock } from './helpers/prisma.mock';

const { AppModule } = require('../apps/api/src/app.module') as {
  AppModule: new (...args: never[]) => unknown;
};

const DAY_MS = 24 * 60 * 60 * 1_000;

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const today = new Date();
const TO = dateOnly(today);
const FROM = dateOnly(new Date(today.getTime() - 29 * DAY_MS));

const BY_USER = [
  {
    userId: 'user-1',
    calls: 3,
    failedCalls: 1,
    inputTokens: '1000',
    outputTokens: '200',
    costUsd: '0.0003',
    unknownCostCalls: 1,
  },
  {
    userId: 'user-2',
    calls: 1,
    failedCalls: 0,
    inputTokens: '500',
    outputTokens: '100',
    costUsd: '0.0001',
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
    costUsd: '0.00025',
    unknownCostCalls: 0,
  },
  {
    task: 'EMAIL_CLASSIFICATION',
    calls: 2,
    failedCalls: 0,
    inputTokens: '600',
    outputTokens: '100',
    costUsd: '0.00015',
    unknownCostCalls: 1,
  },
];

const BY_CONVERSATION = [
  {
    userId: 'user-1',
    conversationId: 'conversation-1',
    calls: 2,
    failedCalls: 1,
    inputTokens: '800',
    outputTokens: '150',
    costUsd: '0.0002',
    unknownCostCalls: 0,
  },
  {
    userId: 'user-1',
    conversationId: 'conversation-2',
    calls: 1,
    failedCalls: 0,
    inputTokens: '200',
    outputTokens: '50',
    costUsd: '0.0001',
    unknownCostCalls: 1,
  },
];

describe('AI cost report (e2e)', () => {
  let app: INestApplication<App>;
  let token: string;
  let prismaMock: PrismaMock;
  const userRole = { findUnique: jest.fn().mockResolvedValue(null) };

  beforeEach(async () => {
    jest.clearAllMocks();
    token = createTestJwt({ sub: 'admin-1' });
    prismaMock = createPrismaMock();
    const moduleFixture = await applyE2eTestOverrides(
      Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(PrismaService)
        .useValue({ ...prismaMock, userRole }),
    ).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => app?.close());

  it('rejects a user without ADMIN before querying', async () => {
    await request(app.getHttpServer())
      .get(`/api/intelligence/admin/ai-costs?from=${FROM}&to=${TO}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    expect(prismaMock.$queryRaw).not.toHaveBeenCalled();
  });

  it('returns the report by user, task and conversation for ADMIN', async () => {
    userRole.findUnique.mockResolvedValue({ role: 'ADMIN' });
    prismaMock.$queryRaw
      .mockResolvedValueOnce(BY_USER)
      .mockResolvedValueOnce(BY_TASK)
      .mockResolvedValueOnce(BY_CONVERSATION);

    const response = await request(app.getHttpServer())
      .get(`/api/intelligence/admin/ai-costs?from=${FROM}&to=${TO}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(3);
    expect(response.body.data).toMatchObject({
      range: {
        from: FROM,
        to: TO,
        retentionDays: 90,
        truncated: false,
      },
      totals: {
        calls: 4,
        failedCalls: 1,
        inputTokens: 1_500,
        outputTokens: 300,
        costUsd: 0.0004,
        unknownCostCalls: 1,
      },
    });
    expect(response.body.data.byUser).toHaveLength(2);
    expect(response.body.data.byTask).toHaveLength(2);
    expect(response.body.data.byConversation).toHaveLength(2);
    expect(
      response.body.data.byConversation.map(
        (item: { conversationId: string }) => item.conversationId,
      ),
    ).toEqual(['conversation-1', 'conversation-2']);
    expect(JSON.stringify(response.body.data)).not.toContain('private test');
  });

  it('rejects an invalid or out-of-retention range', async () => {
    userRole.findUnique.mockResolvedValue({ role: 'ADMIN' });

    await request(app.getHttpServer())
      .get('/api/intelligence/admin/ai-costs?from=2026-02-31&to=2026-03-01')
      .set('Authorization', `Bearer ${token}`)
      .expect(400);

    await request(app.getHttpServer())
      .get(
        `/api/intelligence/admin/ai-costs?from=${dateOnly(
          new Date(today.getTime() - 200 * DAY_MS),
        )}&to=${dateOnly(new Date(today.getTime() - 190 * DAY_MS))}`,
      )
      .set('Authorization', `Bearer ${token}`)
      .expect(400);

    await request(app.getHttpServer())
      .get('/api/intelligence/admin/ai-costs')
      .set('Authorization', `Bearer ${token}`)
      .expect(400);

    expect(prismaMock.$queryRaw).not.toHaveBeenCalled();
  });

  it('returns zero totals when the range has no calls', async () => {
    userRole.findUnique.mockResolvedValue({ role: 'ADMIN' });
    prismaMock.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);

    const response = await request(app.getHttpServer())
      .get(`/api/intelligence/admin/ai-costs?from=${FROM}&to=${TO}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.data.totals).toEqual({
      calls: 0,
      failedCalls: 0,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      unknownCostCalls: 0,
      averageDailyCostUsd: 0,
      averageDailyCostPerUserUsd: 0,
    });
    expect(response.body.data.byUser).toEqual([]);
    expect(response.body.data.byTask).toEqual([]);
    expect(response.body.data.byConversation).toEqual([]);
  });
});
