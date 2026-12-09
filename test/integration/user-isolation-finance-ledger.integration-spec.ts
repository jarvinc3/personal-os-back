import {
  createFinanceWorkspace,
  isoInstant,
  readTransferGroupIds,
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
const LEDGER_LABELS = [
  'movimiento',
  'transferencia',
  'pago de tarjeta',
] as const;
type LedgerLabel = (typeof LEDGER_LABELS)[number];

type LedgerResource = {
  label: LedgerLabel;
  labelPlural: string;
  id: string;
  listPath: string;
  itemPath: string;
  updateBody: Record<string, unknown>;
};

describe('Aislamiento entre usuarios: movimientos de finanzas', () => {
  let isolation: IsolationHarness;
  let workspace: FinanceWorkspace;
  let resources: LedgerResource[] = [];

  beforeAll(async () => {
    isolation = await createIsolationHarness();
    workspace = await createFinanceWorkspace({
      isolation,
      token: isolation.alice.token,
    });
    resources = await createAliceMovements();
  }, 120_000);

  afterAll(async () => {
    if (isolation) {
      await isolation.close();
    }
  }, 60_000);

  async function createAliceMovements(): Promise<LedgerResource[]> {
    const alice = isolation.alice.token;
    const expense = await isolation.post({
      token: alice,
      path: `${FINANCE}/transactions`,
      body: {
        accountId: workspace.fundingAccountId,
        type: 'DEBIT',
        amount: 25,
        transactionDate: isoInstant(),
        description: 'Café de Alicia',
      },
    });
    const transfer = await isolation.post({
      token: alice,
      path: `${FINANCE}/transfers`,
      body: {
        amount: 100,
        fromAccountId: workspace.fundingAccountId,
        toAccountId: workspace.targetAccountId,
        transactionDate: isoInstant(),
      },
    });
    const transferIds = readTransferGroupIds(transfer);
    const cardPayment = await isolation.post({
      token: alice,
      path: `${FINANCE}/card-payments`,
      body: {
        fromAccountId: workspace.fundingAccountId,
        cardId: workspace.cardId,
        amount: 50,
        transactionDate: isoInstant(),
      },
    });
    const cardPaymentIds = readTransferGroupIds(cardPayment);

    return [
      {
        label: 'movimiento',
        labelPlural: 'movimientos',
        id: readResourceId(expense),
        listPath: `${FINANCE}/transactions`,
        itemPath: `${FINANCE}/transactions/${readResourceId(expense)}`,
        updateBody: { amount: 999, description: 'Tomado por B' },
      },
      {
        label: 'transferencia',
        labelPlural: 'transferencias',
        id: transferIds.movementId,
        listPath: `${FINANCE}/transactions`,
        itemPath: `${FINANCE}/transfers/${transferIds.movementId}`,
        updateBody: { amount: 999 },
      },
      {
        label: 'pago de tarjeta',
        labelPlural: 'pagos de tarjeta',
        id: cardPaymentIds.movementId,
        listPath: `${FINANCE}/transactions`,
        itemPath: `${FINANCE}/card-payments/${cardPaymentIds.movementId}`,
        updateBody: { amount: 999 },
      },
    ];
  }

  it('A ve sus movimientos y B no ve ninguno', async () => {
    const listedByAlice = await isolation.get({
      token: isolation.alice.token,
      path: `${FINANCE}/transactions`,
    });
    expect(listedByAlice.status).toBe(200);
    const aliceIds = readIds(listedByAlice);
    for (const resource of resources) {
      expect(aliceIds).toContain(resource.id);
    }

    const listedByBob = await isolation.get({
      token: isolation.bob.token,
      path: `${FINANCE}/transactions`,
    });
    expect(listedByBob.status).toBe(200);
    expect(readIds(listedByBob)).toEqual([]);
  }, 60_000);

  it.each(LEDGER_LABELS)(
    'B no puede leer, editar ni borrar un %s de A',
    async (label) => {
      const resource = findResource(resources, label);

      const readByBob = await isolation.get({
        token: isolation.bob.token,
        path: `${FINANCE}/transactions/${resource.id}`,
      });
      expectNoAccess({ label, step: 'leer', response: readByBob });

      const updatedByBob = await isolation.patch({
        token: isolation.bob.token,
        path: resource.itemPath,
        body: resource.updateBody,
      });
      expectNoAccess({ label, step: 'editar', response: updatedByBob });

      const deletedByBob = await isolation.remove({
        token: isolation.bob.token,
        path: resource.itemPath,
      });
      expectNoAccess({ label, step: 'borrar', response: deletedByBob });

      const stillByAlice = await isolation.get({
        token: isolation.alice.token,
        path: `${FINANCE}/transactions/${resource.id}`,
      });
      expect(stillByAlice.status).toBe(200);
      expect(readResourceId(stillByAlice)).toBe(resource.id);
    },
    60_000,
  );

  it('B no ve las cuentas de A desde el estado de cuenta de su propia cuenta', async () => {
    const listed = await isolation.get({
      token: isolation.bob.token,
      path: `${FINANCE}/transactions?accountId=${workspace.fundingAccountId}`,
    });
    expect(listed.status).toBe(200);
    expect(readIds(listed)).toEqual([]);
  }, 60_000);

  it('B no puede registrar un movimiento ni una transferencia en las cuentas de A', async () => {
    const createdByBob = await isolation.post({
      token: isolation.bob.token,
      path: `${FINANCE}/transactions`,
      body: {
        accountId: workspace.fundingAccountId,
        type: 'DEBIT',
        amount: 10,
        transactionDate: isoInstant(),
      },
    });
    expectNoAccess({
      label: 'cuenta de A',
      step: 'crear movimiento',
      response: createdByBob,
    });

    const transferredByBob = await isolation.post({
      token: isolation.bob.token,
      path: `${FINANCE}/transfers`,
      body: {
        amount: 10,
        fromAccountId: workspace.fundingAccountId,
        toAccountId: workspace.targetAccountId,
        transactionDate: isoInstant(),
      },
    });
    expectNoAccess({
      label: 'cuenta de A',
      step: 'crear transferencia',
      response: transferredByBob,
    });
  }, 60_000);
});

function findResource(
  resources: LedgerResource[],
  label: LedgerLabel,
): LedgerResource {
  const resource = resources.find((item) => item.label === label);
  if (!resource) {
    throw new Error(`Unknown ledger resource: ${label}`);
  }
  return resource;
}
