import 'reflect-metadata';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  getPrismaClientClass,
  type PrismaService,
} from '@personal-os/database';
import {
  createBhdImportHarness,
  type BhdEmailFixture,
  type BhdImportHarness,
} from './helpers/bhd-import.harness';
import {
  cardAlertEmail,
  incomingTransferEmail,
  serviceEmail,
} from './fixtures/qa19-bhd/qa19-matrix';

const connectionString = process.env.TEST_DATABASE_URL;
if (
  !connectionString ||
  !['localhost', '127.0.0.1', '[::1]'].includes(
    new URL(connectionString).hostname,
  )
) {
  throw new Error(
    'Hybrid categorization integration tests require a local TEST_DATABASE_URL',
  );
}

const pool = new Pool({ connectionString, max: 4 });
const PrismaClient = getPrismaClientClass();
const prisma = new PrismaClient({
  adapter: new PrismaPg(pool),
}) as PrismaService;
const harness: BhdImportHarness = createBhdImportHarness(prisma);
const createdUserIds: string[] = [];
const ENRICHMENT_TASK = 'finance.merchant-enrichment';

async function createUser(suffix: string) {
  const user = await harness.createUser(suffix);
  createdUserIds.push(user.userId);
  return user;
}

async function categoryId(name: string): Promise<string> {
  const category = await prisma.finCategory.findFirstOrThrow({
    where: { isSystem: true, name },
    select: { id: true },
  });
  return category.id;
}

async function importEmails(
  user: Awaited<ReturnType<typeof createUser>>,
  emails: BhdEmailFixture[],
) {
  const messageIds: string[] = [];
  for (const email of emails) {
    messageIds.push(await harness.createMessage(user, email));
  }
  const manifest = await harness.service.run({
    userId: user.userId,
    dryRun: false,
    selection: { messageIds },
  });
  return { manifest, messageIds };
}

beforeEach(() => {
  harness.clearModelResponse();
});

afterAll(async () => {
  await harness.deleteUsers(createdUserIds);
  await prisma.$disconnect();
  await pool.end();
});

describe('Categorización híbrida de comercios importados por correo', () => {
  it('aplica al primer movimiento la categoría del comercio nuevo y no repite la IA después', async () => {
    const user = await createUser('hybrid-new');
    const food = await categoryId('Alimentación');
    harness.setTaskModelResponse(ENRICHMENT_TASK, {
      name: 'Supermercados Nacional',
      categoryName: 'Alimentación',
      aliasOfMerchantId: null,
      confidence: 0.93,
    });

    const { manifest } = await importEmails(user, [
      cardAlertEmail({
        messageId: 'hybrid-new-1',
        transactionDate: '2031-06-01T15:00:00.000Z',
        amount: '650.00',
        currency: 'DOP',
        merchant: 'SM NACIONAL LOPE DE VE',
      }),
      cardAlertEmail({
        messageId: 'hybrid-new-2',
        transactionDate: '2031-06-02T15:00:00.000Z',
        amount: '720.50',
        currency: 'DOP',
        merchant: 'SM NACIONAL LOPE DE VE',
      }),
    ]);

    expect(manifest.items.map((item) => item.execution?.outcome)).toEqual([
      'APPLIED',
      'APPLIED',
    ]);
    const rows = await prisma.finTransaction.findMany({
      where: { userId: user.userId },
      orderBy: { transactionDate: 'asc' },
    });
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.categoryId)).toEqual([food, food]);
    expect(rows[0].merchantId).toBeTruthy();
    expect(rows[1].merchantId).toBe(rows[0].merchantId);
    expect(rows[0].notes).toContain('Categoría tomada del comercio');

    const merchants = await prisma.finMerchant.findMany({
      where: { userId: user.userId },
    });
    expect(merchants).toHaveLength(1);
    expect(merchants[0]).toMatchObject({
      name: 'Supermercados Nacional',
      normalizedKey: 'SM NACIONAL LOPE DE VE',
      categoryId: food,
      categorySource: 'LEARNED',
    });
    expect(harness.modelCallsForTask(ENRICHMENT_TASK)).toBe(1);
  });

  it('vincula una variante como alias de un comercio existente y respeta su categoría manual', async () => {
    const user = await createUser('hybrid-alias');
    const transport = await categoryId('Transporte');
    await categoryId('Alimentación');
    const uber = await prisma.finMerchant.create({
      data: {
        userId: user.userId,
        name: 'Uber',
        normalizedKey: 'UBER',
        categoryId: transport,
        categorySource: 'MANUAL',
      },
      select: { id: true },
    });
    harness.setTaskModelResponse(ENRICHMENT_TASK, {
      name: 'Uber',
      categoryName: 'Alimentación',
      aliasOfMerchantId: uber.id,
      confidence: 0.96,
    });

    const { manifest } = await importEmails(user, [
      cardAlertEmail({
        messageId: 'hybrid-alias-1',
        transactionDate: '2031-06-03T15:00:00.000Z',
        amount: '120.00',
        currency: 'DOP',
        merchant: 'Ubr',
      }),
      cardAlertEmail({
        messageId: 'hybrid-alias-2',
        transactionDate: '2031-06-04T15:00:00.000Z',
        amount: '95.00',
        currency: 'DOP',
        merchant: 'Ubr',
      }),
    ]);

    expect(manifest.items.map((item) => item.execution?.outcome)).toEqual([
      'APPLIED',
      'APPLIED',
    ]);
    const rows = await prisma.finTransaction.findMany({
      where: { userId: user.userId },
      orderBy: { transactionDate: 'asc' },
    });
    expect(rows.map((row) => row.merchantId)).toEqual([uber.id, uber.id]);
    expect(rows.map((row) => row.categoryId)).toEqual([transport, transport]);
    await expect(
      prisma.finMerchant.count({ where: { userId: user.userId } }),
    ).resolves.toBe(1);
    const aliases = await prisma.finMerchantAlias.findMany({
      where: { userId: user.userId },
    });
    expect(aliases).toEqual([
      expect.objectContaining({
        merchantId: uber.id,
        alias: 'Ubr',
        normalizedKey: 'UBR',
      }),
    ]);
    expect(harness.modelCallsForTask(ENRICHMENT_TASK)).toBe(1);
  });

  it('ignora una categoría del comercio que no corresponde al tipo del movimiento', async () => {
    const user = await createUser('hybrid-wrong-type');
    const income = await prisma.finCategory.findFirstOrThrow({
      where: { isSystem: true, type: 'INCOME' },
      select: { id: true },
    });
    const existing = await prisma.finMerchant.create({
      data: {
        userId: user.userId,
        name: 'Uber',
        normalizedKey: 'UBER',
        categoryId: income.id,
        categorySource: 'LEARNED',
      },
      select: { id: true },
    });

    const { manifest } = await importEmails(user, [
      cardAlertEmail({
        messageId: 'hybrid-wrong-type-1',
        transactionDate: '2031-06-09T15:00:00.000Z',
        amount: '90.00',
        currency: 'DOP',
        merchant: 'Uber',
      }),
    ]);

    expect(manifest.items[0]?.execution?.outcome).toBe('APPLIED');
    const row = await prisma.finTransaction.findFirstOrThrow({
      where: { userId: user.userId },
    });
    expect(row).toMatchObject({ merchantId: existing.id, categoryId: null });
    const stored = await prisma.finMerchant.findUniqueOrThrow({
      where: { id: existing.id },
    });
    expect(stored).toMatchObject({
      categoryId: income.id,
      categorySource: 'LEARNED',
    });
    expect(harness.modelCallsForTask(ENRICHMENT_TASK)).toBe(0);
  });

  it('guarda el movimiento sin categoría cuando falla el enriquecimiento', async () => {
    const user = await createUser('hybrid-failure');

    const { manifest } = await importEmails(user, [
      cardAlertEmail({
        messageId: 'hybrid-failure-1',
        transactionDate: '2031-06-05T15:00:00.000Z',
        amount: '80.00',
        currency: 'DOP',
        merchant: 'Ubr',
      }),
    ]);

    expect(manifest.items[0]?.execution?.outcome).toBe('APPLIED');
    const row = await prisma.finTransaction.findFirstOrThrow({
      where: { userId: user.userId },
    });
    expect(row.categoryId).toBeNull();
    expect(row.merchantId).toBeTruthy();
    const merchant = await prisma.finMerchant.findUniqueOrThrow({
      where: { id: row.merchantId! },
    });
    expect(merchant.categoryId).toBeNull();
    expect(merchant.normalizedKey).toBe('UBR');
    expect(harness.modelCallsForTask(ENRICHMENT_TASK)).toBe(1);
  });

  it('una transferencia no dispara enriquecimiento y queda sin categoría', async () => {
    const user = await createUser('hybrid-transfer');
    harness.setTaskModelResponse(ENRICHMENT_TASK, {
      name: 'Ordenante Sintético',
      categoryName: 'Alimentación',
      aliasOfMerchantId: null,
      confidence: 0.99,
    });

    const { manifest } = await importEmails(user, [
      incomingTransferEmail({
        messageId: 'hybrid-transfer-1',
        transactionDate: '2031-06-06T15:00:00.000Z',
        amount: '300.00',
      }),
    ]);

    expect(manifest.items[0]?.execution?.outcome).toBe('APPLIED');
    const row = await prisma.finTransaction.findFirstOrThrow({
      where: { userId: user.userId },
    });
    expect(row.categoryId).toBeNull();
    expect(harness.modelCallsForTask(ENRICHMENT_TASK)).toBe(0);
  });

  it('conserva la pista del clasificador cuando es una categoría visible', async () => {
    const user = await createUser('hybrid-hint');
    const food = await categoryId('Alimentación');
    harness.setTaskModelResponse('EMAIL_CLASSIFICATION', {
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
      confidence: 0.95,
      transaction: {
        kind: 'TRANSACTION',
        amount: 40,
        currency: 'DOP',
        transactionDate: '2031-06-07T15:00:00.000Z',
        direction: 'DEBIT',
        movementClass: 'PURCHASE',
        bankStatusNormalized: 'COMPLETED',
        last4: '1111',
        merchant: 'Comercio Clasificado',
        categoryNameHint: 'Alimentación',
      },
    });

    const { manifest } = await importEmails(user, [
      serviceEmail({
        messageId: 'hybrid-hint-1',
        subject: 'Consumo con categoría sugerida',
        text: 'Tu tarjeta registró un consumo de RD$40.00. Fecha y hora de la transacción: 07/06/2031 - 11:00 AM.',
        receivedAt: '2031-06-07T15:02:00.000Z',
      }),
    ]);

    expect(manifest.items[0]?.execution?.outcome).toBe('APPLIED');
    const row = await prisma.finTransaction.findFirstOrThrow({
      where: { userId: user.userId },
    });
    expect(row.categoryId).toBe(food);
    const message = await prisma.aiEmailMessage.findFirstOrThrow({
      where: { userId: user.userId },
      select: { classification: true },
    });
    expect(message.classification).toMatchObject({
      transaction: { categoryNameHint: 'Alimentación' },
    });
  });

  it('descarta una pista de categoría inventada antes de guardarla', async () => {
    const user = await createUser('hybrid-hint-invented');
    harness.setTaskModelResponse('EMAIL_CLASSIFICATION', {
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
      confidence: 0.95,
      transaction: {
        kind: 'TRANSACTION',
        amount: 55,
        currency: 'DOP',
        transactionDate: '2031-06-08T15:00:00.000Z',
        direction: 'DEBIT',
        movementClass: 'PURCHASE',
        bankStatusNormalized: 'COMPLETED',
        last4: '1111',
        merchant: 'Comercio Clasificado',
        categoryNameHint: 'Categoría Inventada',
      },
    });

    const { manifest } = await importEmails(user, [
      serviceEmail({
        messageId: 'hybrid-hint-invented-1',
        subject: 'Consumo con categoría inventada',
        text: 'Tu tarjeta registró un consumo de RD$55.00. Fecha y hora de la transacción: 08/06/2031 - 11:00 AM.',
        receivedAt: '2031-06-08T15:02:00.000Z',
      }),
    ]);

    expect(manifest.items[0]?.execution?.outcome).toBe('APPLIED');
    const row = await prisma.finTransaction.findFirstOrThrow({
      where: { userId: user.userId },
    });
    expect(row.categoryId).toBeNull();
    const message = await prisma.aiEmailMessage.findFirstOrThrow({
      where: { userId: user.userId },
      select: { classification: true },
    });
    expect(message.classification).toMatchObject({
      transaction: { merchant: 'Comercio Clasificado' },
    });
    expect(message.classification).not.toMatchObject({
      transaction: { categoryNameHint: expect.anything() },
    });
  });
});
