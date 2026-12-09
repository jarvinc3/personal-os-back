import {
  createFinanceWorkspace,
  isoInstant,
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
const PLANNED_LABELS = [
  'presupuesto',
  'meta de ahorro',
  'préstamo',
  'cobro',
] as const;
type PlannedLabel = (typeof PLANNED_LABELS)[number];

type PlannedResource = {
  label: PlannedLabel;
  id: string;
  collectionPath: string;
  readPath: string;
  updateBody: Record<string, unknown>;
};

describe('Aislamiento entre usuarios: planificación de finanzas', () => {
  let isolation: IsolationHarness;
  let workspace: FinanceWorkspace;
  let resources: PlannedResource[] = [];

  beforeAll(async () => {
    isolation = await createIsolationHarness();
    workspace = await createFinanceWorkspace({
      isolation,
      token: isolation.alice.token,
    });
    resources = await createAlicePlanning();
  }, 120_000);

  afterAll(async () => {
    if (isolation) {
      await isolation.close();
    }
  }, 60_000);

  async function createAlicePlanning(): Promise<PlannedResource[]> {
    const alice = isolation.alice.token;
    const budget = await isolation.post({
      token: alice,
      path: `${FINANCE}/budgets`,
      body: {
        name: 'Presupuesto de Alicia',
        categoryIds: [workspace.expenseCategoryId],
        periodType: 'MONTHLY',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        amountLimit: 500,
      },
    });
    const goal = await isolation.post({
      token: alice,
      path: `${FINANCE}/savings-goals`,
      body: {
        name: 'Meta de Alicia',
        targetAmount: 1_000,
        accountId: workspace.fundingAccountId,
      },
    });
    const loan = await isolation.post({
      token: alice,
      path: `${FINANCE}/loans`,
      body: {
        lenderName: 'Prestamista de Alicia',
        originalAmount: 1_000,
        currentBalance: 1_000,
        installmentAmount: 100,
        installmentFreq: 'MONTHLY',
        totalInstallments: 10,
        nextDueDate: '2027-01-15',
        disbursementAccountId: workspace.fundingAccountId,
      },
    });
    const receivable = await isolation.post({
      token: alice,
      path: `${FINANCE}/receivables`,
      body: {
        debtorName: 'Deudor de Alicia',
        description: 'Préstamo de Alicia',
        amount: 300,
      },
    });

    return [
      {
        label: 'presupuesto',
        id: readResourceId(budget),
        collectionPath: `${FINANCE}/budgets`,
        readPath: `${FINANCE}/budgets/${readResourceId(budget)}`,
        updateBody: { amountLimit: 9_999 },
      },
      {
        label: 'meta de ahorro',
        id: readResourceId(goal),
        collectionPath: `${FINANCE}/savings-goals`,
        readPath: `${FINANCE}/savings-goals/${readResourceId(goal)}`,
        updateBody: { targetAmount: 9_999 },
      },
      {
        label: 'préstamo',
        id: readResourceId(loan),
        collectionPath: `${FINANCE}/loans`,
        readPath: `${FINANCE}/loans/${readResourceId(loan)}`,
        updateBody: { lenderName: 'Tomado por B' },
      },
      {
        label: 'cobro',
        id: readResourceId(receivable),
        collectionPath: `${FINANCE}/receivables`,
        readPath: `${FINANCE}/receivables/${readResourceId(receivable)}`,
        updateBody: { debtorName: 'Tomado por B' },
      },
    ];
  }

  it('A ve sus cuatro registros de planificación', async () => {
    expect(resources).toHaveLength(4);
    const alice = isolation.alice.token;
    for (const resource of resources) {
      const read = await isolation.get({
        token: alice,
        path: resource.readPath,
      });
      expect({ label: resource.label, status: read.status }).toEqual({
        label: resource.label,
        status: 200,
      });
      expect(readResourceId(read)).toBe(resource.id);
      const listed = await isolation.get({
        token: alice,
        path: resource.collectionPath,
      });
      expect(readIds(listed)).toContain(resource.id);
    }
  }, 60_000);

  it.each(PLANNED_LABELS)(
    'B no ve el %s de A en su propia lista',
    async (label) => {
      const resource = findResource(resources, label);
      const listed = await isolation.get({
        token: isolation.bob.token,
        path: resource.collectionPath,
      });
      expect(listed.status).toBe(200);
      expect(readIds(listed)).not.toContain(resource.id);
    },
    60_000,
  );

  it.each(PLANNED_LABELS)(
    'B no puede leer, editar ni borrar el %s de A',
    async (label) => {
      const resource = findResource(resources, label);

      const read = await isolation.get({
        token: isolation.bob.token,
        path: resource.readPath,
      });
      expectNoAccess({ label, step: 'leer', response: read });

      const updated = await isolation.patch({
        token: isolation.bob.token,
        path: resource.readPath,
        body: resource.updateBody,
      });
      expectNoAccess({ label, step: 'editar', response: updated });

      const deleted = await isolation.remove({
        token: isolation.bob.token,
        path: resource.readPath,
      });
      expectNoAccess({ label, step: 'borrar', response: deleted });

      const stillByAlice = await isolation.get({
        token: isolation.alice.token,
        path: resource.readPath,
      });
      expect(stillByAlice.status).toBe(200);
      expect(readResourceId(stillByAlice)).toBe(resource.id);
    },
    60_000,
  );

  it('B no puede abonar a la meta ni cobrar el préstamo de A', async () => {
    const goal = findResource(resources, 'meta de ahorro');
    const contribution = await isolation.post({
      token: isolation.bob.token,
      path: `${FINANCE}/savings-goals/${goal.id}/contributions`,
      body: {
        amount: 10,
        fromAccountId: workspace.fundingAccountId,
        date: isoInstant(),
      },
    });
    expectNoAccess({
      label: 'meta de ahorro',
      step: 'abonar',
      response: contribution,
    });

    const loan = findResource(resources, 'préstamo');
    const installment = await isolation.post({
      token: isolation.bob.token,
      path: `${FINANCE}/loans/${loan.id}/pay-next-installment`,
      body: { accountId: workspace.fundingAccountId },
    });
    expectNoAccess({
      label: 'préstamo',
      step: 'pagar cuota',
      response: installment,
    });
  }, 60_000);

  it('B no puede presupuestar la categoría de A', async () => {
    const createdByBob = await isolation.post({
      token: isolation.bob.token,
      path: `${FINANCE}/budgets`,
      body: {
        name: 'Presupuesto intruso',
        categoryIds: [workspace.expenseCategoryId],
        periodType: 'MONTHLY',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        amountLimit: 100,
      },
    });
    expectNoAccess({
      label: 'categoría de A',
      step: 'crear presupuesto',
      response: createdByBob,
    });
  }, 60_000);
});

function findResource(
  resources: PlannedResource[],
  label: PlannedLabel,
): PlannedResource {
  const resource = resources.find((item) => item.label === label);
  if (!resource) {
    throw new Error(`Unknown planning resource: ${label}`);
  }
  return resource;
}
