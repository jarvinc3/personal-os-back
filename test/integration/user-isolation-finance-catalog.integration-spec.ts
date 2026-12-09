import {
  createIsolationHarness,
  expectNoAccess,
  readResourceId,
  readIds,
  type IsolationHarness,
} from './helpers/user-isolation.harness';

const FINANCE = '/api/finance';
const CATALOG_LABELS = [
  'instituciones',
  'cuentas',
  'tarjetas',
  'categorías',
] as const;
type CatalogLabel = (typeof CATALOG_LABELS)[number];

type CatalogResource = {
  label: CatalogLabel;
  id: string;
  collectionPath: string;
  readPath: string | null;
  updateBody: Record<string, unknown>;
};

describe('Aislamiento entre usuarios: catálogo de finanzas', () => {
  let isolation: IsolationHarness;
  let resources: CatalogResource[] = [];

  beforeAll(async () => {
    isolation = await createIsolationHarness();
    resources = await createAliceCatalog();
  }, 120_000);

  afterAll(async () => {
    if (isolation) {
      await isolation.close();
    }
  }, 60_000);

  async function createAliceCatalog(): Promise<CatalogResource[]> {
    const alice = isolation.alice.token;
    const institution = await isolation.post({
      token: alice,
      path: `${FINANCE}/institutions`,
      body: { name: 'Banco de Alicia', type: 'bank' },
    });
    const institutionId = readResourceId(institution);
    const account = await isolation.post({
      token: alice,
      path: `${FINANCE}/accounts`,
      body: {
        institutionId,
        name: 'Cuenta de Alicia',
        type: 'SAVINGS',
        accountNumberLast4: '4321',
      },
    });
    const card = await isolation.post({
      token: alice,
      path: `${FINANCE}/cards`,
      body: {
        institutionId,
        name: 'Tarjeta de Alicia',
        type: 'CREDIT',
        network: 'VISA',
        lastFour: '9876',
      },
    });
    const category = await isolation.post({
      token: alice,
      path: `${FINANCE}/categories`,
      body: { name: 'Categoría de Alicia', type: 'EXPENSE' },
    });

    return [
      {
        label: 'instituciones',
        id: institutionId,
        collectionPath: `${FINANCE}/institutions`,
        readPath: null,
        updateBody: { name: 'Institución tomada' },
      },
      {
        label: 'cuentas',
        id: readResourceId(account),
        collectionPath: `${FINANCE}/accounts`,
        readPath: `${FINANCE}/accounts/${readResourceId(account)}`,
        updateBody: { name: 'Cuenta tomada' },
      },
      {
        label: 'tarjetas',
        id: readResourceId(card),
        collectionPath: `${FINANCE}/cards`,
        readPath: `${FINANCE}/cards/${readResourceId(card)}`,
        updateBody: { name: 'Tarjeta tomada' },
      },
      {
        label: 'categorías',
        id: readResourceId(category),
        collectionPath: `${FINANCE}/categories`,
        readPath: null,
        updateBody: { name: 'Categoría tomada' },
      },
    ];
  }

  it('A ve sus cuatro recursos de catálogo', async () => {
    expect(resources).toHaveLength(4);
    for (const resource of resources) {
      const listed = await isolation.get({
        token: isolation.alice.token,
        path: resource.collectionPath,
      });
      expect({ label: resource.label, status: listed.status }).toEqual({
        label: resource.label,
        status: 200,
      });
      expect(readIds(listed)).toContain(resource.id);
    }
  }, 60_000);

  it.each(CATALOG_LABELS)(
    'B no ve las %s de A en su propia lista',
    async (label) => {
      const resource = findResource(resources, label);
      const listedByBob = await isolation.get({
        token: isolation.bob.token,
        path: resource.collectionPath,
      });
      expect(listedByBob.status).toBe(200);
      expect(readIds(listedByBob)).not.toContain(resource.id);
    },
    60_000,
  );

  it.each(CATALOG_LABELS)(
    'B no puede leer, editar ni borrar %s de A',
    async (label) => {
      const resource = findResource(resources, label);

      if (resource.readPath) {
        const readByBob = await isolation.get({
          token: isolation.bob.token,
          path: resource.readPath,
        });
        expectNoAccess({ label, step: 'leer', response: readByBob });
      }

      const updatedByBob = await isolation.patch({
        token: isolation.bob.token,
        path: `${resource.collectionPath}/${resource.id}`,
        body: resource.updateBody,
      });
      expectNoAccess({ label, step: 'editar', response: updatedByBob });
      expect({ label, step: 'editar', status: updatedByBob.status }).toEqual({
        label,
        step: 'editar',
        status: 404,
      });

      const deletedByBob = await isolation.remove({
        token: isolation.bob.token,
        path: `${resource.collectionPath}/${resource.id}`,
      });
      expectNoAccess({ label, step: 'borrar', response: deletedByBob });

      await expectStillOwnedByAlice(resource);
    },
    60_000,
  );

  it('B no puede crear su cuenta dentro de la institución de A', async () => {
    const institution = findResource(resources, 'instituciones');
    const createdByBob = await isolation.post({
      token: isolation.bob.token,
      path: `${FINANCE}/accounts`,
      body: {
        institutionId: institution.id,
        name: 'Cuenta intrusa',
        type: 'SAVINGS',
        accountNumberLast4: '5555',
      },
    });
    expectNoAccess({
      label: 'institución',
      step: 'crear cuenta',
      response: createdByBob,
    });
  }, 60_000);

  it('lo que A borró no aparece en la papelera de B', async () => {
    const discarded = await isolation.post({
      token: isolation.alice.token,
      path: `${FINANCE}/categories`,
      body: { name: 'Categoría descartada de Alicia', type: 'EXPENSE' },
    });
    const discardedId = readResourceId(discarded);
    await isolation.remove({
      token: isolation.alice.token,
      path: `${FINANCE}/categories/${discardedId}`,
    });

    const aliceBin = await isolation.get({
      token: isolation.alice.token,
      path: `${FINANCE}/recycle-bin`,
    });
    expect(aliceBin.status).toBe(200);
    expect(JSON.stringify(aliceBin.body)).toContain(discardedId);

    const bobBin = await isolation.get({
      token: isolation.bob.token,
      path: `${FINANCE}/recycle-bin`,
    });
    expect(bobBin.status).toBe(200);
    expect(JSON.stringify(bobBin.body)).not.toContain(discardedId);
  }, 60_000);

  async function expectStillOwnedByAlice(
    resource: CatalogResource,
  ): Promise<void> {
    if (resource.readPath) {
      const readByAlice = await isolation.get({
        token: isolation.alice.token,
        path: resource.readPath,
      });
      expect(readByAlice.status).toBe(200);
      expect(readResourceId(readByAlice)).toBe(resource.id);
      return;
    }
    const listedByAlice = await isolation.get({
      token: isolation.alice.token,
      path: resource.collectionPath,
    });
    expect(readIds(listedByAlice)).toContain(resource.id);
  }
});

function findResource(
  resources: CatalogResource[],
  label: CatalogLabel,
): CatalogResource {
  const resource = resources.find((item) => item.label === label);
  if (!resource) {
    throw new Error(`Unknown catalog resource: ${label}`);
  }
  return resource;
}
