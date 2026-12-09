import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { PrismaPg } from '@prisma/adapter-pg';
import { getPrismaClientClass, PrismaService } from '@personal-os/database';
import { Pool } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types';
import { applyE2eTestOverrides } from '../../helpers/e2e-test.providers';
import { createTestJwt } from '../../helpers/jwt.helper';
import { applyTestEnv } from '../../helpers/test-env';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const LOCAL_DATABASE_MESSAGE =
  'User isolation tests require a migrated local TEST_DATABASE_URL';
const ISOLATION_MODULE_SLUGS = ['finance', 'ai'];
/**
 * Statuses that deny without a payload. Routes disagree today: ownership checks
 * answer 400, a non-pending proposal answers 409 and most routes answer 404.
 */
const DENIED_STATUSES = [400, 403, 404, 409];

export type IsolationUser = {
  id: string;
  token: string;
};

export type IsolationRequest = {
  token: string;
  path: string;
};

export type IsolationWriteRequest = IsolationRequest & {
  body?: Record<string, unknown>;
};

export type IsolationResponse = {
  status: number;
  body: unknown;
};

export type DenialCheck = {
  label: string;
  step: string;
  response: IsolationResponse;
};

export type IsolationHarness = {
  prisma: PrismaService;
  alice: IsolationUser;
  bob: IsolationUser;
  get: (target: IsolationRequest) => Promise<IsolationResponse>;
  post: (target: IsolationWriteRequest) => Promise<IsolationResponse>;
  patch: (target: IsolationWriteRequest) => Promise<IsolationResponse>;
  remove: (target: IsolationRequest) => Promise<IsolationResponse>;
  close: () => Promise<void>;
};

export function readLocalTestDatabaseUrl(): string {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) {
    throw new Error(LOCAL_DATABASE_MESSAGE);
  }
  if (!LOCAL_HOSTS.includes(new URL(connectionString).hostname)) {
    throw new Error(LOCAL_DATABASE_MESSAGE);
  }
  return connectionString;
}

/**
 * Boots the real application over HTTP against the migrated test database so a
 * second user can attempt to reach the first user's rows by id.
 */
export async function createIsolationHarness(): Promise<IsolationHarness> {
  const connectionString = readLocalTestDatabaseUrl();
  // The application graph validates its environment when it is imported, so
  // the test environment must be installed first.
  applyTestEnv();
  // Loaded lazily so the one-time ts-jest transpile does not run twice.
  const { AppModule } = require('../../../apps/api/src/app.module') as {
    AppModule: new (...args: never[]) => unknown;
  };

  const pool = new Pool({ connectionString, max: 4 });
  const PrismaClient = getPrismaClientClass();
  const prisma = new PrismaClient({
    adapter: new PrismaPg(pool),
  }) as unknown as PrismaService;
  await prisma.$connect();

  const moduleFixture = await applyE2eTestOverrides(
    Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(ThrottlerStorage)
      .useValue(allowEveryRequestThrottlerStorage()),
  ).compile();

  const app = moduleFixture.createNestApplication<INestApplication<App>>();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  await app.init();

  const alice = await createIsolationUser(prisma, 'alice');
  const bob = await createIsolationUser(prisma, 'bob');

  return {
    prisma,
    alice,
    bob,
    get: (target) =>
      send(request(app.getHttpServer()).get(target.path), target),
    post: (target) =>
      send(
        request(app.getHttpServer())
          .post(target.path)
          .send(target.body ?? {}),
        target,
      ),
    patch: (target) =>
      send(
        request(app.getHttpServer())
          .patch(target.path)
          .send(target.body ?? {}),
        target,
      ),
    remove: (target) =>
      send(request(app.getHttpServer()).delete(target.path), target),
    close: () => closeIsolationHarness({ app, prisma, pool, alice, bob }),
  };
}

export async function createIsolationUser(
  prisma: PrismaService,
  label: 'alice' | 'bob',
): Promise<IsolationUser> {
  const id = randomUUID();
  await prisma.user.create({
    data: {
      id,
      email: `${label}-${id}@user-isolation.integration.test`,
      fullName: `Isolation ${label}`,
    },
  });
  await enableIsolationModules(prisma, id);
  return {
    id,
    token: createTestJwt({ sub: id, email: `${label}@test.local` }),
  };
}

export function readIds(response: IsolationResponse): string[] {
  const payload = (response.body as { data?: unknown }).data;
  const items = Array.isArray(payload)
    ? payload
    : (payload as { items?: unknown } | undefined)?.items;
  if (!Array.isArray(items)) {
    throw new Error(`Expected a list: ${JSON.stringify(response.body)}`);
  }
  return items.map((item) => String((item as { id?: unknown }).id));
}

export function readResourceId(response: IsolationResponse): string {
  const id = (response.body as { data?: { id?: unknown } }).data?.id;
  if (typeof id !== 'string') {
    throw new Error(`Expected a resource: ${JSON.stringify(response.body)}`);
  }
  return id;
}

/**
 * A foreign id must never return data. The repository answers 404 on most
 * routes, 400 on the ones that go through FinanceOwnershipService and 409 on a
 * proposal that is not pending; this checks the payload and the denial.
 */
export function expectNoAccess({ label, step, response }: DenialCheck): void {
  expect({
    label,
    step,
    denied: DENIED_STATUSES.includes(response.status),
    status: response.status,
    body: response.body,
  }).toMatchObject({ denied: true });
  expect((response.body as { data?: unknown }).data).toBeUndefined();
}

async function send(
  pendingRequest: request.Test,
  target: IsolationRequest,
): Promise<IsolationResponse> {
  const response = await pendingRequest.set(
    'Authorization',
    `Bearer ${target.token}`,
  );
  return { status: response.status, body: response.body };
}

async function enableIsolationModules(
  prisma: PrismaService,
  userId: string,
): Promise<void> {
  const modules = await prisma.module.findMany({
    where: { slug: { in: ISOLATION_MODULE_SLUGS } },
    select: { id: true, slug: true },
  });
  if (modules.length !== ISOLATION_MODULE_SLUGS.length) {
    throw new Error(`Missing modules: ${ISOLATION_MODULE_SLUGS.join(', ')}`);
  }
  for (const module of modules) {
    await prisma.userModule.create({
      data: { userId, moduleId: module.id, isEnabled: true, config: {} },
    });
  }
}

function allowEveryRequestThrottlerStorage(): ThrottlerStorage {
  return {
    increment: () =>
      Promise.resolve({
        totalHits: 0,
        timeToExpire: 1,
        isBlocked: false,
        timeToBlockExpire: 0,
      }),
    getRecord: () => undefined,
  } as unknown as ThrottlerStorage;
}

async function closeIsolationHarness({
  app,
  prisma,
  pool,
  alice,
  bob,
}: {
  app: INestApplication<App>;
  prisma: PrismaService;
  pool: Pool;
  alice: IsolationUser;
  bob: IsolationUser;
}): Promise<void> {
  const ids = [alice.id, bob.id];
  await prisma.aiConsentEvent.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await app.close();
  await prisma.$disconnect();
  await pool.end();
}
