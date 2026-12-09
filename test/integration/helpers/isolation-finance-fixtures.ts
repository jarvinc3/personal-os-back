import {
  readResourceId,
  type IsolationHarness,
  type IsolationResponse,
} from './user-isolation.harness';

const FINANCE = '/api/finance';

export type FinanceWorkspace = {
  institutionId: string;
  fundingAccountId: string;
  targetAccountId: string;
  cardId: string;
  expenseCategoryId: string;
};

export type FinanceWorkspaceRequest = {
  isolation: IsolationHarness;
  token: string;
};

/** The instruments a finance case needs: two accounts, a credit card and a category. */
export async function createFinanceWorkspace({
  isolation,
  token,
}: FinanceWorkspaceRequest): Promise<FinanceWorkspace> {
  const institution = await isolation.post({
    token,
    path: `${FINANCE}/institutions`,
    body: { name: 'Banco de pruebas', type: 'bank' },
  });
  const institutionId = readResourceId(institution);
  const fundingAccountId = await createAccount({
    isolation,
    token,
    institutionId,
    name: 'Cuenta principal',
    lastFour: '1000',
  });
  const targetAccountId = await createAccount({
    isolation,
    token,
    institutionId,
    name: 'Cuenta destino',
    lastFour: '2000',
  });
  const cardId = readResourceId(
    await isolation.post({
      token,
      path: `${FINANCE}/cards`,
      body: {
        institutionId,
        name: 'Tarjeta de pruebas',
        type: 'CREDIT',
        network: 'VISA',
        lastFour: '3000',
      },
    }),
  );
  const expenseCategoryId = readResourceId(
    await isolation.post({
      token,
      path: `${FINANCE}/categories`,
      body: { name: 'Gastos de pruebas', type: 'EXPENSE' },
    }),
  );
  await isolation.post({
    token,
    path: `${FINANCE}/cards/${cardId}/balances`,
    body: { currency: 'DOP', balance: 0, creditLimit: 20_000 },
  });
  await isolation.post({
    token,
    path: `${FINANCE}/transactions`,
    body: {
      accountId: fundingAccountId,
      type: 'CREDIT',
      amount: 5_000,
      transactionDate: isoInstant(),
    },
  });
  return {
    institutionId,
    fundingAccountId,
    targetAccountId,
    cardId,
    expenseCategoryId,
  };
}

async function createAccount({
  isolation,
  token,
  institutionId,
  name,
  lastFour,
}: FinanceWorkspaceRequest & {
  institutionId: string;
  name: string;
  lastFour: string;
}): Promise<string> {
  const created = await isolation.post({
    token,
    path: `${FINANCE}/accounts`,
    body: {
      institutionId,
      name,
      type: 'SAVINGS',
      accountNumberLast4: lastFour,
    },
  });
  return readResourceId(created);
}

export function isoInstant(date: Date = new Date()): string {
  return date.toISOString();
}

export function readTransferGroupIds(response: IsolationResponse): {
  groupId: string;
  movementId: string;
} {
  const payload = (
    response.body as {
      data?: { transferGroupId?: unknown; debit?: { id?: unknown } };
    }
  ).data;
  const groupId = payload?.transferGroupId;
  const movementId = payload?.debit?.id;
  if (typeof groupId !== 'string' || typeof movementId !== 'string') {
    throw new Error(
      `Expected a transfer group: ${JSON.stringify(response.body)}`,
    );
  }
  return { groupId, movementId };
}
