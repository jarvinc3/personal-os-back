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
  type BhdUser,
} from './helpers/bhd-import.harness';

const connectionString = process.env.TEST_DATABASE_URL;
if (
  !connectionString ||
  !['localhost', '127.0.0.1', '[::1]'].includes(
    new URL(connectionString).hostname,
  )
) {
  throw new Error(
    'Merchant normalization integration tests require a local TEST_DATABASE_URL',
  );
}

const pool = new Pool({ connectionString, max: 4 });
const PrismaClient = getPrismaClientClass();
const prisma = new PrismaClient({
  adapter: new PrismaPg(pool),
}) as PrismaService;
const harness: BhdImportHarness = createBhdImportHarness(prisma);
const createdUsers: BhdUser[] = [];

afterAll(async () => {
  await harness.deleteUsers(createdUsers.map((user) => user.userId));
  await prisma.$disconnect();
  await pool.end();
});

describe('Normalización de comercios en importación por correo', () => {
  it('no crea comercio con el nombre del titular en una transferencia entrante', async () => {
    const user = await harness.createUser('merchant-729', {
      fullName: 'Jarvin R Collado Terrero',
    });
    createdUsers.push(user);
    const email: BhdEmailFixture = {
      messageId: 'merchant-729-transfer',
      from: 'Notificaciones@bhd.com.do',
      subject: 'Notificaciones',
      date: '2031-05-01T16:49:00.000Z',
      text: [
        'Estimado(a): TITULAR DE PRUEBA',
        'Has recibido una transferencia de Pago al Instante.',
        'A continuación, el detalle de la transacción:',
        'Producto : DO26BCBHXXXXXXXXXXXXXXXX1111',
        'Tipo de producto: CUENTA DE AHORRO',
        'Banco Origen: BANCO SINTÉTICO, C. POR A.',
        'Ordenante: Sr Jarvin R Collado Terrero',
        'Monto: RD$500.00',
        'Fecha y hora de la transacción: 01/05/2031 12:47 PM',
      ].join(' '),
    };
    const messageId = await harness.createMessage(user, email);

    const manifest = await harness.service.run({
      userId: user.userId,
      dryRun: false,
      selection: { messageIds: [messageId] },
    });

    expect(manifest.items[0]?.execution).toMatchObject({
      outcome: 'APPLIED',
    });
    const transactions = await prisma.finTransaction.findMany({
      where: { userId: user.userId },
    });
    expect(transactions).toHaveLength(1);
    expect(transactions[0]).toMatchObject({
      merchant: 'Comercio desconocido',
      merchantId: null,
    });
    const merchants = await prisma.finMerchant.findMany({
      where: { userId: user.userId },
    });
    expect(merchants).toEqual([]);
  });
});
