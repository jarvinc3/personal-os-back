import {
  createIsolationHarness,
  readResourceId,
  type IsolationHarness,
  type IsolationResponse,
} from './helpers/user-isolation.harness';

const FINANCE = '/api/finance';
const DOP = 'DOP';

type GoalBody = {
  id: string;
  mode: string;
  currentAmount: string;
  accountId: string | null;
};

type AccountBody = {
  id: string;
  balance: string;
};

function dataOf<T>(response: IsolationResponse): T {
  const body = response.body as { data?: T };
  if (!body.data) {
    throw new Error(`Expected data: ${JSON.stringify(response.body)}`);
  }
  return body.data;
}

function errorCode(response: IsolationResponse): string {
  const body = response.body as { code?: string };
  return body.code ?? '';
}

describe('Dedicated savings goals integration', () => {
  let isolation: IsolationHarness;
  let institutionId: string;
  let aliceToken: string;
  let nextLastFour = 1000;

  beforeAll(async () => {
    isolation = await createIsolationHarness();
    aliceToken = isolation.alice.token;
    const institution = await isolation.post({
      token: aliceToken,
      path: `${FINANCE}/institutions`,
      body: { name: 'Banco Dedicado', type: 'bank' },
    });
    expect(institution.status).toBe(201);
    institutionId = readResourceId(institution);
  }, 120_000);

  afterAll(async () => {
    if (isolation) {
      await isolation.close();
    }
  }, 60_000);

  async function createAccount(
    name: string,
    type: 'CHECKING' | 'SAVINGS' | 'INVESTMENT',
  ): Promise<string> {
    nextLastFour += 1;
    const response = await isolation.post({
      token: aliceToken,
      path: `${FINANCE}/accounts`,
      body: {
        institutionId,
        name,
        type,
        accountNumberLast4: String(nextLastFour),
        currency: DOP,
      },
    });
    expect(response.status).toBe(201);
    return readResourceId(response);
  }

  async function createGoal(body: Record<string, unknown>) {
    return isolation.post({
      token: aliceToken,
      path: `${FINANCE}/savings-goals`,
      body: { currency: DOP, ...body },
    });
  }

  async function addMovement(input: {
    accountId: string;
    type: 'CREDIT' | 'DEBIT';
    amount: number;
  }): Promise<void> {
    const response = await isolation.post({
      token: aliceToken,
      path: `${FINANCE}/transactions`,
      body: {
        accountId: input.accountId,
        type: input.type,
        amount: input.amount,
        currency: DOP,
        transactionDate: new Date().toISOString(),
      },
    });
    expect(response.status).toBe(201);
  }

  async function readGoal(goalId: string): Promise<GoalBody> {
    const response = await isolation.get({
      token: aliceToken,
      path: `${FINANCE}/savings-goals/${goalId}`,
    });
    expect(response.status).toBe(200);
    return dataOf<GoalBody>(response);
  }

  async function readAccount(accountId: string): Promise<AccountBody> {
    const response = await isolation.get({
      token: aliceToken,
      path: `${FINANCE}/accounts/${accountId}`,
    });
    expect(response.status).toBe(200);
    return dataOf<AccountBody>(response);
  }

  it('reflects the account balance in a dedicated goal after every movement', async () => {
    const investmentId = await createAccount('Inversión Alcanza', 'INVESTMENT');
    const savingsId = await createAccount('Ahorros origen', 'SAVINGS');
    await addMovement({
      accountId: investmentId,
      type: 'CREDIT',
      amount: 400,
    });
    await addMovement({ accountId: savingsId, type: 'CREDIT', amount: 1000 });

    const created = await createGoal({
      name: 'Alcanza',
      targetAmount: 1000,
      accountId: investmentId,
      mode: 'DEDICATED',
    });
    expect(created.status).toBe(201);
    const goalId = readResourceId(created);
    expect(dataOf<GoalBody>(created)).toMatchObject({
      mode: 'DEDICATED',
      currentAmount: '400.00',
      accountId: investmentId,
    });

    const transfer = await isolation.post({
      token: aliceToken,
      path: `${FINANCE}/transfers`,
      body: {
        fromAccountId: savingsId,
        toAccountId: investmentId,
        amount: 300,
        currency: DOP,
        transactionDate: new Date().toISOString(),
      },
    });
    expect(transfer.status).toBe(201);
    expect((await readGoal(goalId)).currentAmount).toBe('700.00');

    const adjustment = await isolation.post({
      token: aliceToken,
      path: `${FINANCE}/balance-adjustments`,
      body: { accountId: investmentId, balance: 200 },
    });
    expect(adjustment.status).toBe(201);
    expect((await readGoal(goalId)).currentAmount).toBe('200.00');

    await addMovement({ accountId: investmentId, type: 'DEBIT', amount: 50 });
    expect((await readGoal(goalId)).currentAmount).toBe('150.00');

    const allocations = await isolation.get({
      token: aliceToken,
      path: `${FINANCE}/savings-goals/${goalId}/allocations`,
    });
    expect(allocations.status).toBe(200);
    expect(dataOf<{ items: unknown[] }>(allocations).items).toEqual([]);

    const manualAllocation = await isolation.post({
      token: aliceToken,
      path: `${FINANCE}/savings-goals/${goalId}/allocations`,
      body: { amount: 10 },
    });
    expect(manualAllocation.status).toBe(409);
    expect(errorCode(manualAllocation)).toBe(
      'GOAL_DEDICATED_USES_ACCOUNT_BALANCE',
    );

    const earmarkOnDedicated = await createGoal({
      name: 'No permitida',
      targetAmount: 100,
      accountId: investmentId,
    });
    expect(earmarkOnDedicated.status).toBe(409);
    expect(errorCode(earmarkOnDedicated)).toBe('ACCOUNT_HAS_DEDICATED_GOAL');

    const secondDedicated = await createGoal({
      name: 'Otra dedicada',
      targetAmount: 100,
      accountId: investmentId,
      mode: 'DEDICATED',
    });
    expect(secondDedicated.status).toBe(409);
    expect(errorCode(secondDedicated)).toBe('ACCOUNT_HAS_DEDICATED_GOAL');
  }, 60_000);

  it('rejects dedicated mode on CHECKING and on accounts with EARMARK goals', async () => {
    const checkingId = await createAccount('Corriente', 'CHECKING');
    const checkingGoal = await createGoal({
      name: 'No permitida',
      targetAmount: 100,
      accountId: checkingId,
      mode: 'DEDICATED',
    });
    expect(checkingGoal.status).toBe(400);
    expect(errorCode(checkingGoal)).toBe('DEDICATED_ACCOUNT_TYPE_NOT_ALLOWED');

    const savingsId = await createAccount('Ahorros compartidos', 'SAVINGS');
    const earmark = await createGoal({
      name: 'Viaje',
      targetAmount: 100,
      accountId: savingsId,
    });
    expect(earmark.status).toBe(201);
    const dedicatedOnEarmark = await createGoal({
      name: 'No permitida',
      targetAmount: 100,
      accountId: savingsId,
      mode: 'DEDICATED',
    });
    expect(dedicatedOnEarmark.status).toBe(409);
    expect(errorCode(dedicatedOnEarmark)).toBe('ACCOUNT_HAS_EARMARK_GOALS');
  }, 60_000);

  it('keeps the account and its money when the dedicated goal is deleted', async () => {
    const investmentId = await createAccount('Inversión borrado', 'INVESTMENT');
    await addMovement({
      accountId: investmentId,
      type: 'CREDIT',
      amount: 350,
    });
    const created = await createGoal({
      name: 'Fondo temporal',
      targetAmount: 1000,
      accountId: investmentId,
      mode: 'DEDICATED',
    });
    expect(created.status).toBe(201);
    const goalId = readResourceId(created);

    const archiveWhileActive = await isolation.patch({
      token: aliceToken,
      path: `${FINANCE}/accounts/${investmentId}`,
      body: { isActive: false },
    });
    expect(archiveWhileActive.status).toBe(409);
    expect(errorCode(archiveWhileActive)).toBe('ACCOUNT_HAS_GOAL_MONEY');

    const deleted = await isolation.remove({
      token: aliceToken,
      path: `${FINANCE}/savings-goals/${goalId}`,
    });
    expect(deleted.status).toBe(200);

    const missingGoal = await isolation.get({
      token: aliceToken,
      path: `${FINANCE}/savings-goals/${goalId}`,
    });
    expect(missingGoal.status).toBe(404);
    expect((await readAccount(investmentId)).balance).toBe('350.00');

    const replacement = await createGoal({
      name: 'Fondo nuevo',
      targetAmount: 500,
      accountId: investmentId,
      mode: 'DEDICATED',
    });
    expect(replacement.status).toBe(201);
    expect(dataOf<GoalBody>(replacement).currentAmount).toBe('350.00');
  }, 60_000);

  it('accepts a SAVINGS account as dedicated', async () => {
    const savingsId = await createAccount('Ahorro meta', 'SAVINGS');
    await addMovement({ accountId: savingsId, type: 'CREDIT', amount: 250 });
    const created = await createGoal({
      name: 'Emergencias',
      targetAmount: 500,
      accountId: savingsId,
      mode: 'DEDICATED',
    });
    expect(created.status).toBe(201);
    expect(dataOf<GoalBody>(created)).toMatchObject({
      mode: 'DEDICATED',
      currentAmount: '250.00',
    });
  }, 60_000);
});
