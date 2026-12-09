import { createHash } from 'node:crypto';
import {
  createIsolationHarness,
  expectNoAccess,
  readResourceId,
  readIds,
  type IsolationHarness,
  type IsolationResponse,
} from './helpers/user-isolation.harness';

const INTELLIGENCE = '/api/intelligence';
const CONVERSATIONS = `${INTELLIGENCE}/conversations`;
const SUGGESTIONS = `${INTELLIGENCE}/view-suggestions`;
const PROPOSALS = `${INTELLIGENCE}/email/product-proposals`;
const ACTIONS = `${INTELLIGENCE}/actions`;
const CONSENT = `${INTELLIGENCE}/preferences/consent`;
const VIEW_ROUTE = '/finance/transactions';
const VIEW_NAME = 'transactions';

describe('Aislamiento entre usuarios: inteligencia', () => {
  let isolation: IsolationHarness;
  let conversationId = '';
  let suggestionId = '';
  let proposalId = '';
  let actionId = '';

  beforeAll(async () => {
    isolation = await createIsolationHarness();
    const conversation = await isolation.post({
      token: isolation.alice.token,
      path: CONVERSATIONS,
    });
    conversationId = readResourceId(conversation);
    suggestionId = await seedAliceSuggestion();
    proposalId = await seedAliceProposal();
    actionId = await seedAliceAction();
  }, 120_000);

  afterAll(async () => {
    if (isolation) {
      await isolation.close();
    }
  }, 60_000);

  async function seedAliceSuggestion(): Promise<string> {
    const label = 'Revisar el presupuesto';
    const suggestion = await isolation.prisma.aiViewSuggestion.create({
      data: {
        userId: isolation.alice.id,
        route: VIEW_ROUTE,
        viewKey: `view:${VIEW_NAME}`,
        suggestionKey: createHash('sha256').update(label).digest('hex'),
        label,
        prompt: 'Revisá cuánto te queda del presupuesto',
        expiresAt: new Date(Date.now() + 3_600_000),
      },
      select: { id: true },
    });
    return suggestion.id;
  }

  async function seedAliceProposal(): Promise<string> {
    const proposal = await isolation.prisma.aiEmailProductProposal.create({
      data: {
        userId: isolation.alice.id,
        productType: 'ACCOUNT',
        deduplicationKey: 'bhd.com.do:ACCOUNT:9090',
        draft: {
          productType: 'ACCOUNT',
          name: 'Cuenta BHD ****9090',
          lastFour: '9090',
          currency: 'DOP',
          accountType: 'SAVINGS',
          cardType: null,
          network: null,
          accountId: null,
          institution: {
            name: 'BHD',
            type: 'bank',
            domain: 'bhd.com.do',
            country: 'DO',
          },
          accountNumberCiphertext: null,
          accountNumberHash: null,
        },
      },
      select: { id: true },
    });
    return proposal.id;
  }

  async function seedAliceAction(): Promise<string> {
    const action = await isolation.prisma.aiAction.create({
      data: {
        userId: isolation.alice.id,
        actionType: 'finance.update_budget',
        targetModule: 'finance',
        payload: { budgetId: 'budget-1' },
        policy: 'CONFIRM_REQUIRED',
      },
      select: { id: true },
    });
    return action.id;
  }

  it('B no puede leer la acción de A y A sí lee su estado', async () => {
    const readByAlice = await isolation.get({
      token: isolation.alice.token,
      path: `${ACTIONS}/${actionId}`,
    });
    expect(readByAlice.status).toBe(200);
    expect(readResourceId(readByAlice)).toBe(actionId);

    const readByBob = await isolation.get({
      token: isolation.bob.token,
      path: `${ACTIONS}/${actionId}`,
    });
    expectNoAccess({
      label: 'acción',
      step: 'leer',
      response: readByBob,
    });
  }, 60_000);

  it('A conserva su conversación y B no la ve ni la puede borrar', async () => {
    const readByAlice = await isolation.get({
      token: isolation.alice.token,
      path: `${CONVERSATIONS}/${conversationId}`,
    });
    expect(readByAlice.status).toBe(200);
    expect(readResourceId(readByAlice)).toBe(conversationId);

    const listedByBob = await isolation.get({
      token: isolation.bob.token,
      path: CONVERSATIONS,
    });
    expect(listedByBob.status).toBe(200);
    expect(readIds(listedByBob)).not.toContain(conversationId);

    const readByBob = await isolation.get({
      token: isolation.bob.token,
      path: `${CONVERSATIONS}/${conversationId}`,
    });
    expectNoAccess({
      label: 'conversación',
      step: 'leer',
      response: readByBob,
    });

    const deletedByBob = await isolation.remove({
      token: isolation.bob.token,
      path: `${CONVERSATIONS}/${conversationId}`,
    });
    expectNoAccess({
      label: 'conversación',
      step: 'borrar',
      response: deletedByBob,
    });

    const stillByAlice = await isolation.get({
      token: isolation.alice.token,
      path: `${CONVERSATIONS}/${conversationId}`,
    });
    expect(stillByAlice.status).toBe(200);
  }, 60_000);

  it('B no ve la sugerencia de vista de A ni la puede descartar', async () => {
    const scope = `?route=${VIEW_ROUTE}&view=${VIEW_NAME}`;
    const listedByAlice = await isolation.get({
      token: isolation.alice.token,
      path: `${SUGGESTIONS}${scope}`,
    });
    expect(listedByAlice.status).toBe(200);
    expect(suggestionIds(listedByAlice)).toContain(suggestionId);

    const listedByBob = await isolation.get({
      token: isolation.bob.token,
      path: `${SUGGESTIONS}${scope}`,
    });
    expect(listedByBob.status).toBe(200);
    expect(suggestionIds(listedByBob)).toEqual([]);

    const dismissedByBob = await isolation.remove({
      token: isolation.bob.token,
      path: `${SUGGESTIONS}/${suggestionId}`,
    });
    expectNoAccess({
      label: 'sugerencia de vista',
      step: 'descartar',
      response: dismissedByBob,
    });

    const stillByAlice = await isolation.get({
      token: isolation.alice.token,
      path: `${SUGGESTIONS}${scope}`,
    });
    expect(suggestionIds(stillByAlice)).toContain(suggestionId);
  }, 60_000);

  it('B no puede ver, editar, aprobar ni descartar la propuesta de A', async () => {
    const listedByBob = await isolation.get({
      token: isolation.bob.token,
      path: PROPOSALS,
    });
    expect(listedByBob.status).toBe(200);
    expect(readIds(listedByBob)).not.toContain(proposalId);

    const updatedByBob = await isolation.patch({
      token: isolation.bob.token,
      path: `${PROPOSALS}/${proposalId}`,
      body: { name: 'Tomada por B' },
    });
    expectNoAccess({
      label: 'propuesta',
      step: 'editar',
      response: updatedByBob,
    });

    const approvedByBob = await isolation.post({
      token: isolation.bob.token,
      path: `${PROPOSALS}/${proposalId}/approve`,
    });
    expectNoAccess({
      label: 'propuesta',
      step: 'aprobar',
      response: approvedByBob,
    });

    const discardedByBob = await isolation.post({
      token: isolation.bob.token,
      path: `${PROPOSALS}/${proposalId}/discard`,
    });
    expectNoAccess({
      label: 'propuesta',
      step: 'descartar',
      response: discardedByBob,
    });

    const listedByAlice = await isolation.get({
      token: isolation.alice.token,
      path: PROPOSALS,
    });
    expect(readIds(listedByAlice)).toContain(proposalId);
  }, 60_000);

  it('el consentimiento de A no cambia cuando B cambia el suyo', async () => {
    const revokedByAlice = await isolation.patch({
      token: isolation.alice.token,
      path: CONSENT,
      body: { contributeToGlobalKnowledge: false },
    });
    expect(revokedByAlice.status).toBe(200);

    const readByBob = await isolation.get({
      token: isolation.bob.token,
      path: CONSENT,
    });
    expect(readByBob.status).toBe(200);
    expect(readByBob.body).toMatchObject({
      data: { contributeToGlobalKnowledge: true },
    });

    await isolation.patch({
      token: isolation.bob.token,
      path: CONSENT,
      body: { contributeToGlobalKnowledge: true },
    });
    const readByAlice = await isolation.get({
      token: isolation.alice.token,
      path: CONSENT,
    });
    expect(readByAlice.body).toMatchObject({
      data: { contributeToGlobalKnowledge: false },
    });
  }, 60_000);
});

function suggestionIds(response: IsolationResponse): string[] {
  const payload = (response.body as { data?: { suggestions?: unknown } }).data;
  const suggestions = payload?.suggestions;
  if (!Array.isArray(suggestions)) {
    throw new Error(`Expected suggestions: ${JSON.stringify(response.body)}`);
  }
  return suggestions.map((item) => String((item as { id?: unknown }).id));
}
