import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { PrismaService } from '@personal-os/database';
import { AiSignalReplayService } from '@personal-os/intelligence';
import { applyE2eTestOverrides } from './helpers/e2e-test.providers';
import { createTestJwt } from './helpers/jwt.helper';
import { createPrismaMock } from './helpers/prisma.mock';

const { AppModule } = require('../apps/api/src/app.module') as {
  AppModule: new (...args: never[]) => unknown;
};

const replayResult = {
  dryRun: true,
  filters: {
    userId: null,
    from: null,
    to: null,
    limit: 20,
    signalIds: null,
  },
  counts: {
    events: 1,
    signals: 1,
    imported: 0,
    duplicate: 0,
    reviewRequired: 0,
    skipped: 0,
    errors: 0,
  },
  results: [
    {
      signalId: 'signal-1',
      userId: 'user-1',
      eventId: 'ai.signal.routed:signal-1',
      status: 'CANDIDATE',
      outcome: null,
      reason: null,
      transactionId: null,
      error: null,
    },
  ],
};

describe('Signal replay admin API (e2e)', () => {
  let app: INestApplication<App>;
  let token: string;
  let replay: { replay: jest.Mock };
  const userRole = { findUnique: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    token = createTestJwt({ sub: 'admin-1' });
    replay = { replay: jest.fn().mockResolvedValue(replayResult) };
    const moduleFixture = await applyE2eTestOverrides(
      Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(PrismaService)
        .useValue({ ...createPrismaMock(), userRole })
        .overrideProvider(AiSignalReplayService)
        .useValue(replay),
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

  it('rejects a user without ADMIN before invoking the replay', async () => {
    userRole.findUnique.mockResolvedValue(null);

    await request(app.getHttpServer())
      .post('/api/intelligence/admin/signals/replay')
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(403);

    expect(replay.replay).not.toHaveBeenCalled();
  });

  it('runs a dry-run by default for ADMIN', async () => {
    userRole.findUnique.mockResolvedValue({ role: 'ADMIN' });

    const response = await request(app.getHttpServer())
      .post('/api/intelligence/admin/signals/replay')
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(200);

    expect(replay.replay).toHaveBeenCalledWith({
      dryRun: true,
      limit: 20,
    });
    expect(response.body.data).toMatchObject({
      dryRun: true,
      counts: { events: 1, signals: 1, imported: 0 },
    });
  });

  it('passes bounded filters and explicit ids to the replay', async () => {
    userRole.findUnique.mockResolvedValue({ role: 'ADMIN' });

    await request(app.getHttpServer())
      .post('/api/intelligence/admin/signals/replay')
      .set('Authorization', `Bearer ${token}`)
      .send({
        dryRun: false,
        userId: 'user-1',
        from: '2026-11-01T00:00:00.000Z',
        to: '2026-11-30T23:59:59.999Z',
        limit: 50,
        signalIds: ['signal-1'],
      })
      .expect(200);

    expect(replay.replay).toHaveBeenCalledWith({
      dryRun: false,
      userId: 'user-1',
      from: '2026-11-01T00:00:00.000Z',
      to: '2026-11-30T23:59:59.999Z',
      limit: 50,
      signalIds: ['signal-1'],
    });
  });

  it('rejects invalid ranges, limits, dates or empty signal ids without calling the service', async () => {
    userRole.findUnique.mockResolvedValue({ role: 'ADMIN' });

    const invalidBodies = [
      { limit: 101 },
      { limit: 0 },
      { from: 'no-es-fecha' },
      { signalIds: [] },
    ];
    for (const body of invalidBodies) {
      await request(app.getHttpServer())
        .post('/api/intelligence/admin/signals/replay')
        .set('Authorization', `Bearer ${token}`)
        .send(body)
        .expect(400);
    }
    expect(replay.replay).not.toHaveBeenCalled();
  });
});
