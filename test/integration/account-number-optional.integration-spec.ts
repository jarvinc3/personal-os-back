import {
  createIsolationHarness,
  readResourceId,
  type IsolationHarness,
} from './helpers/user-isolation.harness';

const FINANCE = '/api/finance';

describe('Número de cuenta opcional en inversión y billeteras digitales', () => {
  let isolation: IsolationHarness;

  beforeAll(async () => {
    isolation = await createIsolationHarness();
  }, 120_000);

  afterAll(async () => {
    if (isolation) {
      await isolation.close();
    }
  }, 60_000);

  async function createInstitution(
    name: string,
    type: string,
  ): Promise<string> {
    const response = await isolation.post({
      token: isolation.alice.token,
      path: `${FINANCE}/institutions`,
      body: { name, type },
    });
    expect(response.status).toBe(201);
    return readResourceId(response);
  }

  it('guarda dos cuentas de inversión sin número en la misma institución', async () => {
    const institutionId = await createInstitution('Alcanza', 'broker');
    const first = await isolation.post({
      token: isolation.alice.token,
      path: `${FINANCE}/accounts`,
      body: {
        institutionId,
        name: 'Fondo Alcanza A',
        type: 'INVESTMENT',
      },
    });
    const second = await isolation.post({
      token: isolation.alice.token,
      path: `${FINANCE}/accounts`,
      body: {
        institutionId,
        name: 'Fondo Alcanza B',
        type: 'INVESTMENT',
      },
    });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const rows = await isolation.prisma.finAccount.findMany({
      where: {
        id: { in: [readResourceId(first), readResourceId(second)] },
      },
      select: {
        accountNumber: true,
        accountNumberLast4: true,
        accountNumberHash: true,
      },
    });
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row).toEqual({
        accountNumber: null,
        accountNumberLast4: null,
        accountNumberHash: null,
      });
    }
  });

  it('guarda una cuenta de billetera digital sin número y la edita sin número', async () => {
    const institutionId = await createInstitution('PayPal', 'digital_wallet');
    const created = await isolation.post({
      token: isolation.alice.token,
      path: `${FINANCE}/accounts`,
      body: {
        institutionId,
        name: 'PayPal',
        type: 'CHECKING',
      },
    });
    expect(created.status).toBe(201);
    const accountId = readResourceId(created);

    const edited = await isolation.patch({
      token: isolation.alice.token,
      path: `${FINANCE}/accounts/${accountId}`,
      body: { name: 'PayPal principal' },
    });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({
      data: { name: 'PayPal principal', accountNumberLast4: null },
    });
  });

  it('quita el número de una cuenta de inversión al editar', async () => {
    const institutionId = await createInstitution('Fondo BHD', 'broker');
    const created = await isolation.post({
      token: isolation.alice.token,
      path: `${FINANCE}/accounts`,
      body: {
        institutionId,
        name: 'Fondo con referencia',
        type: 'INVESTMENT',
        accountNumberLast4: '5678',
      },
    });
    expect(created.status).toBe(201);
    const accountId = readResourceId(created);

    const edited = await isolation.patch({
      token: isolation.alice.token,
      path: `${FINANCE}/accounts/${accountId}`,
      body: { accountNumberLast4: null },
    });

    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({
      data: { accountNumberLast4: null },
    });
    await expect(
      isolation.prisma.finAccount.findFirst({
        where: { id: accountId },
        select: {
          accountNumber: true,
          accountNumberLast4: true,
          accountNumberHash: true,
        },
      }),
    ).resolves.toEqual({
      accountNumber: null,
      accountNumberLast4: null,
      accountNumberHash: null,
    });
  });
});
