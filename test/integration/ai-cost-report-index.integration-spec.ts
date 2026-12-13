import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { getPrismaClientClass, Prisma } from '@personal-os/database';
// eslint-disable-next-line no-restricted-imports -- El test explica el SQL real del informe y su servicio, que el barrel no expone.
import {
  AiCostReportService,
  aiCostConversationRowsQuery,
  aiCostTaskRowsQuery,
  aiCostUserRowsQuery,
  resolveAiCostRange,
  type ResolvedRange,
} from '../../packages/intelligence/src/inference/application/ai-cost-report.service';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const TEST_DATABASE_MESSAGE =
  'AI cost report index tests require a migrated local TEST_DATABASE_URL';
const DAY_MS = 24 * 60 * 60 * 1_000;
const CREATED_AT_INDEX = 'ai_inferences_created_at_idx';
const IN_RANGE_DAYS = 3;
const FAILED_DAYS = 10;
const OUTSIDE_RANGE_DAYS = 95;
/**
 * Filas viejas que quedan fuera del rango: sin ellas una tabla diminuta no le
 * da al planificador motivo para preferir el índice por fecha.
 */
const OUTSIDE_RANGE_FILLERS = 5_000;

const connectionString = process.env.TEST_DATABASE_URL;
if (
  !connectionString ||
  !LOCAL_HOSTS.includes(new URL(connectionString).hostname)
) {
  throw new Error(TEST_DATABASE_MESSAGE);
}

const pool = new Pool({ connectionString, max: 4 });
const PrismaClient = getPrismaClientClass();
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
const reportService = new AiCostReportService(prisma as never);

const now = new Date();
const userId = randomUUID();
const conversationId = randomUUID();
// El informe agrega toda la tabla, así que la tarea lleva un sufijo único para
// comparar su grupo sin las filas que dejaron otras pruebas.
const task = `AI_COST_INDEX_${randomUUID()}`;

function daysAgo(days: number, hours = 12): Date {
  return new Date(now.getTime() - days * DAY_MS + hours * 60 * 60 * 1_000);
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function inference({
  createdAt,
  status = 'SUCCEEDED',
  costUsd = null,
  inputTokens = null,
  outputTokens = null,
}: {
  createdAt: Date;
  status?: 'SUCCEEDED' | 'FAILED';
  costUsd?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
}): Prisma.AiInferenceCreateManyInput {
  return {
    userId,
    task,
    sourceType: 'AI_CONVERSATION',
    sourceId: conversationId,
    provider: 'test-provider',
    model: 'test-model',
    promptVersion: 'prompt-v1',
    schemaVersion: 'schema-v1',
    inputFingerprint: randomUUID().replaceAll('-', '').padEnd(64, '0'),
    fingerprintVersion: 'v1',
    status,
    fallbackCount: 0,
    latencyMs: 10,
    inputTokens,
    outputTokens,
    costUsd,
    createdAt,
    expiresAt: new Date(createdAt.getTime() + 90 * DAY_MS),
  };
}

function costRange(): ResolvedRange {
  return resolveAiCostRange({
    from: dateOnly(daysAgo(89, 0)),
    to: dateOnly(now),
    now,
  });
}

/**
 * Explica el mismo SQL que ejecuta el informe en la misma conexión y con el
 * escaneo secuencial desactivado: así la prueba distingue un índice por fecha
 * de un índice parcial y falla si la consulta no puede apoyarse en él.
 */
async function explain(query: Prisma.Sql): Promise<string> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET LOCAL enable_seqscan = off');
    const plan = await tx.$queryRaw<unknown[]>`EXPLAIN (FORMAT JSON) ${query}`;
    return JSON.stringify(plan);
  });
}

describe('Informe de costo de IA sobre PostgreSQL', () => {
  beforeAll(async () => {
    await prisma.user.create({
      data: {
        id: userId,
        email: `${userId}@ai-cost-report.integration.test`,
        fullName: 'Fixture de costo de IA',
      },
    });
    await prisma.aiInference.createMany({
      data: [
        inference({
          createdAt: daysAgo(IN_RANGE_DAYS),
          costUsd: '0.000300',
          inputTokens: 1_000,
          outputTokens: 200,
        }),
        inference({ createdAt: daysAgo(FAILED_DAYS), status: 'FAILED' }),
        inference({
          createdAt: daysAgo(OUTSIDE_RANGE_DAYS),
          costUsd: '5.000000',
          inputTokens: 999,
          outputTokens: 999,
        }),
        ...Array.from({ length: OUTSIDE_RANGE_FILLERS }, (_, position) =>
          inference({
            createdAt: daysAgo(OUTSIDE_RANGE_DAYS + 1, position % 23),
            costUsd: '1.000000',
            inputTokens: 10,
            outputTokens: 10,
          }),
        ),
      ],
    });
  }, 120_000);

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
    await pool.end();
  });

  it('declara el índice por fecha de la inferencia', async () => {
    const indexes = await prisma.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef
      FROM pg_indexes
      WHERE schemaname = current_schema()
        AND tablename = 'ai_inferences'
        AND indexname = ${CREATED_AT_INDEX}
    `;

    expect(indexes).toHaveLength(1);
    expect(indexes[0].indexdef).toContain('(created_at)');
  });

  it('resuelve las tres agrupaciones con el índice por fecha', async () => {
    const range = costRange();
    const queries: [string, Prisma.Sql][] = [
      ['por usuario', aiCostUserRowsQuery(range)],
      ['por tarea', aiCostTaskRowsQuery(range)],
      ['por conversación', aiCostConversationRowsQuery(range)],
    ];

    const plans = await Promise.all(
      queries.map(async ([label, query]) => [label, await explain(query)]),
    );

    for (const [label, plan] of plans) {
      expect(`${label}: ${plan}`).toContain(CREATED_AT_INDEX);
      expect(`${label}: ${plan}`).not.toContain('Seq Scan');
    }
  });

  it('recorta a 90 días sin cambiar los totales ni las agrupaciones', async () => {
    const report = await reportService.getReport({
      from: costRange().from,
      to: dateOnly(now),
      now,
    });

    expect(report.range.days).toBe(90);
    expect(report.byUser).toContainEqual({
      userId,
      calls: 2,
      failedCalls: 1,
      inputTokens: 1_000,
      outputTokens: 200,
      costUsd: 0.0003,
      unknownCostCalls: 1,
      averageDailyCostUsd: 0.000003,
    });
    expect(report.byTask).toContainEqual({
      task,
      calls: 2,
      failedCalls: 1,
      inputTokens: 1_000,
      outputTokens: 200,
      costUsd: 0.0003,
      unknownCostCalls: 1,
    });
    expect(report.byConversation).toContainEqual({
      userId,
      conversationId,
      calls: 2,
      failedCalls: 1,
      inputTokens: 1_000,
      outputTokens: 200,
      costUsd: 0.0003,
      unknownCostCalls: 1,
    });
  });
});
