import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { getPrismaClientClass, type Prisma } from '@personal-os/database';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const TEST_DATABASE_MESSAGE =
  'AI actions index tests require a migrated local TEST_DATABASE_URL';
const MODULE_INDEX = 'ai_actions_user_module_created_idx';
/** Filas del módulo filtrado: la página que el historial resume. */
const MODULE_ROWS = 300;
/** Acciones de otros módulos del mismo usuario, las que el filtro descarta. */
const OTHER_MODULE_ROWS = 3_000;
const FILLER_MODULES = ['finance', 'intelligence', 'users', 'notifications'];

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

const now = new Date();
const userId = randomUUID();
const TARGET_MODULE = 'finance';

function action({
  targetModule,
  minutesAgo,
}: {
  targetModule: string;
  minutesAgo: number;
}): Prisma.AiActionCreateManyInput {
  return {
    userId,
    originType: 'AGENT',
    actionType: 'FINANCE_TRANSACTION_CREATE',
    targetModule,
    payload: { note: 'fixture' },
    status: 'SUCCESS',
    createdAt: new Date(now.getTime() - minutesAgo * 60 * 1_000),
  };
}

/**
 * Explica la misma lectura que hace `AiActionRepository.listForUser` con el
 * filtro de app: `user_id` y `target_module` fijos, orden por fecha
 * descendente con desempate por `id`, y una fila de más para saber si hay
 * página siguiente. Prisma no expone el SQL del `findMany`, así que la prueba
 * copia la forma de la consulta.
 */
const LIST_SQL = `
  SELECT "id", "action_type", "target_module", "created_at"
  FROM "ai_actions"
  WHERE "user_id" = $1 AND "target_module" = $2
  ORDER BY "created_at" DESC, "id" DESC
  LIMIT 21
`;

function explain(): Promise<string> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET LOCAL enable_seqscan = off');
    const plan = await tx.$queryRawUnsafe<unknown[]>(
      `EXPLAIN (FORMAT JSON) ${LIST_SQL}`,
      userId,
      TARGET_MODULE,
    );
    return JSON.stringify(plan);
  });
}

describe('Actividad del agente filtrada por app en PostgreSQL', () => {
  beforeAll(async () => {
    await prisma.user.create({
      data: {
        id: userId,
        email: `${userId}@ai-actions-index.integration.test`,
        fullName: 'Fixture de actividad por app',
      },
    });
    await prisma.aiAction.createMany({
      data: [
        ...Array.from({ length: MODULE_ROWS }, (_, position) =>
          action({ targetModule: TARGET_MODULE, minutesAgo: position }),
        ),
        ...Array.from({ length: OTHER_MODULE_ROWS }, (_, position) =>
          action({
            targetModule: FILLER_MODULES[position % FILLER_MODULES.length],
            minutesAgo: position,
          }),
        ),
      ],
    });
    // Las estadísticas recién creadas deciden el plan; sin ellas el
    // planificador no conoce la tabla.
    await prisma.$executeRawUnsafe('ANALYZE "ai_actions"');
  }, 120_000);

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
    await pool.end();
  });

  it('declara el índice de la app con la fecha al final', async () => {
    const indexes = await prisma.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef
      FROM pg_indexes
      WHERE schemaname = current_schema()
        AND tablename = 'ai_actions'
        AND indexname = ${MODULE_INDEX}
    `;

    expect(indexes).toHaveLength(1);
    expect(indexes[0].indexdef).toContain(
      '(user_id, target_module, created_at)',
    );
  });

  it('resuelve el filtro por app con el índice y sin recorrer las acciones', async () => {
    const plan = await explain();

    expect(plan).toContain(MODULE_INDEX);
    expect(plan).not.toContain('Seq Scan');
  });

  it('devuelve la página y el cursor igual que sin filtro', async () => {
    const rows = await prisma.aiAction.findMany({
      where: { userId, targetModule: TARGET_MODULE },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 21,
    });

    expect(rows).toHaveLength(21);
    for (let position = 1; position < rows.length; position += 1) {
      const previous = rows[position - 1].createdAt.getTime();
      const current = rows[position].createdAt.getTime();
      expect(previous >= current).toBe(true);
    }
  });
});
