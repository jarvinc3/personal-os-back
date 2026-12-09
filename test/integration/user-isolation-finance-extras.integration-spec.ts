import {
  createFinanceWorkspace,
  type FinanceWorkspace,
} from './helpers/isolation-finance-fixtures';
import {
  createIsolationHarness,
  expectNoAccess,
  readResourceId,
  readIds,
  type IsolationHarness,
} from './helpers/user-isolation.harness';

const FINANCE = '/api/finance';
const SUBSCRIPTIONS = `${FINANCE}/subscriptions`;
const RECONCILIATIONS = `${FINANCE}/reconciliations`;
const EXTRA_LABELS = ['comercio', 'suscripción', 'conciliación'] as const;
type ExtraLabel = (typeof EXTRA_LABELS)[number];

type ExtraResource = {
  label: ExtraLabel;
  id: string;
  listPath: string;
  readPath: string;
  updateBody: Record<string, unknown> | null;
  hasDelete: boolean;
};

describe('Aislamiento entre usuarios: comercios, suscripciones y conciliaciones', () => {
  let isolation: IsolationHarness;
  let workspace: FinanceWorkspace;
  let resources: ExtraResource[] = [];

  beforeAll(async () => {
    isolation = await createIsolationHarness();
    workspace = await createFinanceWorkspace({
      isolation,
      token: isolation.alice.token,
    });
    resources = await createAliceExtras();
  }, 120_000);

  afterAll(async () => {
    if (isolation) {
      await isolation.close();
    }
  }, 60_000);

  async function createAliceExtras(): Promise<ExtraResource[]> {
    const alice = isolation.alice.token;
    const merchant = await isolation.post({
      token: alice,
      path: `${FINANCE}/merchants`,
      body: { name: 'Comercio de Alicia' },
    });
    const subscription = await isolation.post({
      token: alice,
      path: SUBSCRIPTIONS,
      body: {
        name: 'Suscripción de Alicia',
        amount: 15,
        billingCycle: 'MONTHLY',
        anchorDate: '2026-12-01',
        cardId: workspace.cardId,
      },
    });
    const reconciliation = await isolation.post({
      token: alice,
      path: RECONCILIATIONS,
      body: {
        accountId: workspace.fundingAccountId,
        currency: 'DOP',
        asOfDate: '2026-12-01',
        realBalance: 5_000,
      },
    });

    return [
      {
        label: 'comercio',
        id: readResourceId(merchant),
        listPath: `${FINANCE}/merchants`,
        readPath: `${FINANCE}/merchants/${readResourceId(merchant)}`,
        updateBody: { name: 'Comercio tomado' },
        hasDelete: false,
      },
      {
        label: 'suscripción',
        id: readResourceId(subscription),
        listPath: SUBSCRIPTIONS,
        readPath: `${SUBSCRIPTIONS}/${readResourceId(subscription)}`,
        updateBody: { name: 'Suscripción tomada' },
        hasDelete: false,
      },
      {
        label: 'conciliación',
        id: readResourceId(reconciliation),
        listPath: `${RECONCILIATIONS}?accountId=${workspace.fundingAccountId}`,
        readPath: `${RECONCILIATIONS}/${readResourceId(reconciliation)}`,
        updateBody: null,
        hasDelete: true,
      },
    ];
  }

  it('A ve los tres registros y B no ve ninguno en sus listas', async () => {
    expect(resources).toHaveLength(3);
    for (const resource of resources) {
      const readByAlice = await isolation.get({
        token: isolation.alice.token,
        path: resource.readPath,
      });
      expect({ label: resource.label, status: readByAlice.status }).toEqual({
        label: resource.label,
        status: 200,
      });
      expect(readResourceId(readByAlice)).toBe(resource.id);

      const listedByBob = await isolation.get({
        token: isolation.bob.token,
        path: resource.listPath,
      });
      expect({ label: resource.label, status: listedByBob.status }).toEqual({
        label: resource.label,
        status: 200,
      });
      expect(readIds(listedByBob)).not.toContain(resource.id);
    }
  }, 60_000);

  it.each(EXTRA_LABELS)(
    'B no puede leer, editar ni borrar el %s de A',
    async (label) => {
      const resource = findResource(resources, label);

      const read = await isolation.get({
        token: isolation.bob.token,
        path: resource.readPath,
      });
      expectNoAccess({ label, step: 'leer', response: read });

      if (resource.updateBody) {
        const updated = await isolation.patch({
          token: isolation.bob.token,
          path: resource.readPath,
          body: resource.updateBody,
        });
        expectNoAccess({ label, step: 'editar', response: updated });
      }

      if (resource.hasDelete) {
        const deleted = await isolation.remove({
          token: isolation.bob.token,
          path: resource.readPath,
        });
        expectNoAccess({ label, step: 'borrar', response: deleted });
      }

      const stillByAlice = await isolation.get({
        token: isolation.alice.token,
        path: resource.readPath,
      });
      expect(stillByAlice.status).toBe(200);
      expect(readResourceId(stillByAlice)).toBe(resource.id);
    },
    60_000,
  );

  it('B no puede pausar la suscripción de A', async () => {
    const subscription = findResource(resources, 'suscripción');
    const paused = await isolation.post({
      token: isolation.bob.token,
      path: `${SUBSCRIPTIONS}/${subscription.id}/pause`,
    });
    expectNoAccess({ label: 'suscripción', step: 'pausar', response: paused });

    const stillByAlice = await isolation.get({
      token: isolation.alice.token,
      path: subscription.readPath,
    });
    expect(stillByAlice.status).toBe(200);
    expect(readResourceId(stillByAlice)).toBe(subscription.id);
  }, 60_000);
});

function findResource(
  resources: ExtraResource[],
  label: ExtraLabel,
): ExtraResource {
  const resource = resources.find((item) => item.label === label);
  if (!resource) {
    throw new Error(`Unknown finance resource: ${label}`);
  }
  return resource;
}
