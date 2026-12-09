import type { AiAction as StoredAiAction } from '@personal-os/database';
import type {
  AiActionPolicy,
  AiCapabilityDefinition,
  AiExecutionContext,
  JsonObject,
} from '@personal-os/contracts';
import { AI_ACTION_POLICY_VERSION } from '@personal-os/contracts';
import { FinanceAiCapabilities } from '@personal-os/finance';
import {
  AiActionPolicyService,
  AiActionsRepository,
  AiActionsService,
  AiCapabilityRegistry,
  aiActionArgumentDigest,
} from '@personal-os/intelligence';

const USER_ID = 'user-1';
const ACTION_ID = 'finance_budget_update_limit';
const BUDGET_ID = '0f5a1b0c-3c9c-4c58-b0e6-9c4b1e2a7d10';

const CONTEXT: AiExecutionContext = {
  userId: USER_ID,
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

/** Propuesta que el agente arma cuando copia la vista del presupuesto. */
function validProposal(overrides: JsonObject = {}): JsonObject {
  return {
    budgetId: BUDGET_ID,
    categoryName: 'Alimentación',
    currency: 'DOP',
    spentAmount: '7605.00',
    currentLimit: '6500.00',
    proposedLimit: '8000.00',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    reason: 'El gasto del mes ya pasó el tope',
    ...overrides,
  };
}

type FakeActionsRepository = {
  repository: AiActionsRepository;
  store: Map<string, StoredAiAction>;
};

/**
 * Repositorio de acciones en memoria: guarda el historial que la prueba arma y
 * deja al servicio hacer las transiciones que haría Prisma.
 */
function createFakeActionsRepository(): FakeActionsRepository {
  const store = new Map<string, StoredAiAction>();
  let sequence = 0;

  const repository = {
    create(data: {
      userId: string;
      actionType: string;
      targetModule: string;
      payload: Record<string, unknown>;
      policy: AiActionPolicy;
      policyVersion: string;
      argumentDigest: string;
      status?: string;
      result?: Record<string, unknown>;
      originType?: string;
      originReference?: string;
    }) {
      sequence += 1;
      const action = {
        id: `action-${sequence}`,
        originType: data.originType ?? 'AGENT',
        originReference: data.originReference ?? null,
        userId: data.userId,
        actionType: data.actionType,
        targetModule: data.targetModule,
        payload: data.payload,
        policy: data.policy,
        policyVersion: data.policyVersion,
        argumentDigest: data.argumentDigest,
        status: data.status ?? 'PENDING',
        result: data.result ?? null,
        createdAt: new Date(),
        executedAt: null,
      } as unknown as StoredAiAction;
      store.set(action.id, action);
      return action;
    },
    findById(id: string, userId: string) {
      const action = store.get(id);
      return action && action.userId === userId ? action : null;
    },
    findClaimedForExecution(input: { id: string; userId: string }) {
      const action = store.get(input.id);
      return action && action.userId === input.userId ? action : null;
    },
    claimForExecution(id: string, userId: string) {
      return transition(id, userId, 'PENDING', 'RUNNING');
    },
    updateStatus(
      id: string,
      userId: string,
      status: string,
      result?: Record<string, unknown>,
    ) {
      const action = store.get(id);
      if (!action || action.userId !== userId) {
        return { count: 0 };
      }
      store.set(id, {
        ...action,
        status,
        result: result ?? null,
      } as unknown as StoredAiAction);
      return { count: 1 };
    },
    listForUser(userId: string) {
      return [...store.values()].filter((action) => action.userId === userId);
    },
  };

  function transition(
    id: string,
    userId: string,
    from: string,
    to: string,
  ): StoredAiAction | null {
    const action = store.get(id);
    if (!action || action.userId !== userId || action.status !== from) {
      return null;
    }
    const moved = {
      ...action,
      status: to,
      executedAt: new Date(),
    } as unknown as StoredAiAction;
    store.set(id, moved);
    return moved;
  }

  return {
    repository: repository as unknown as AiActionsRepository,
    store,
  };
}

type Harness = {
  registry: AiCapabilityRegistry;
  actions: AiActionsService;
  store: Map<string, StoredAiAction>;
  definition: AiCapabilityDefinition;
};

function createHarness({ moduleEnabled }: { moduleEnabled: boolean }): Harness {
  const { repository, store } = createFakeActionsRepository();
  const registry = new AiCapabilityRegistry(repository);
  const provider = new FinanceAiCapabilities(
    { getAnalyticsSummary: jest.fn() } as never,
    {
      userModule: {
        findFirst: jest
          .fn()
          .mockResolvedValue(moduleEnabled ? { id: 'um-1' } : null),
      },
      user: { findUnique: jest.fn().mockResolvedValue({ timezone: 'UTC' }) },
    } as never,
    { lookup: jest.fn() } as never,
    {
      getBaseCurrency: jest.fn().mockResolvedValue('DOP'),
      getBudget: jest.fn().mockResolvedValue({
        id: BUDGET_ID,
        amountLimit: '6500',
        amountSpent: '7605',
      }),
      updateBudget: jest.fn().mockResolvedValue({
        id: BUDGET_ID,
        amountLimit: '8000.00',
        amountSpent: '7605',
        periodStart: new Date('2026-12-01T00:00:00.000Z'),
        periodEnd: new Date('2026-12-31T00:00:00.000Z'),
        category: { name: 'Alimentación' },
      }),
      listBudgets: jest.fn().mockResolvedValue([]),
    } as never,
  );
  registry.register(provider);

  const [definition] = provider
    .describe()
    .filter((item) => item.id === ACTION_ID);
  if (!definition) {
    throw new Error(`Finance no declara ${ACTION_ID}`);
  }

  return {
    registry,
    actions: new AiActionsService(
      repository,
      new AiActionPolicyService(),
      registry,
      { get: () => 3 } as never,
      { forActions: jest.fn().mockResolvedValue(new Map()) } as never,
    ),
    store,
    definition,
  };
}

/** Acción pendiente tal como quedó guardada cuando el esquema aún la aceptaba. */
function storePendingAction(
  harness: Harness,
  payload: JsonObject,
): StoredAiAction {
  const action = {
    id: 'stored-action-1',
    originType: 'AGENT_CONVERSATION',
    originReference: 'conversation-1',
    userId: USER_ID,
    actionType: ACTION_ID,
    targetModule: 'finance',
    payload,
    policy: 'CONFIRM_REQUIRED',
    policyVersion: AI_ACTION_POLICY_VERSION,
    argumentDigest: aiActionArgumentDigest(payload),
    status: 'PENDING',
    result: null,
    createdAt: new Date(),
    executedAt: null,
  } as unknown as StoredAiAction;
  harness.store.set(action.id, action);
  return action;
}

describe('paridad de una acción migrada entre el agente y la API', () => {
  it('declara la acción una sola vez con su título, reversibilidad y confirmación', () => {
    const { registry } = createHarness({ moduleEnabled: true });
    const descriptor = registry
      .discover('finance')
      .find((candidate) => candidate.id === ACTION_ID);

    expect(descriptor).toMatchObject({
      id: ACTION_ID,
      moduleSlug: 'finance',
      title: 'Cambiar el tope de un presupuesto',
      effect: 'WRITE',
      actionPolicy: 'CONFIRM_REQUIRED',
      reversibility: 'REVERSIBLE',
      confirmation: 'USER_PREFERENCE',
    });
    expect(descriptor).not.toHaveProperty('handler');
  });

  it('rechaza la misma entrada inválida por el agente y por la confirmación REST', async () => {
    const harness = createHarness({ moduleEnabled: true });
    const descriptor = harness.registry
      .discover('finance')
      .find((candidate) => candidate.id === ACTION_ID)!;
    const invalidArguments = validProposal({ budgetId: 'no-es-un-uuid' });

    const proposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability: descriptor,
      rawArguments: invalidArguments,
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:invocation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    const pending = storePendingAction(harness, invalidArguments);
    const confirmed = await harness.actions.confirm(USER_ID, pending.id);

    expect(proposal.outcome).toBe('FAILED');
    expect(confirmed.outcome).toBe('FAILED');
    expect(proposal.action.result).toEqual({
      ok: false,
      error: 'CAPABILITY_INVALID_ARGUMENTS',
    });
    expect(confirmed.action.result).toEqual(proposal.action.result);
  });

  it('rechaza la misma acción con el módulo apagado por el agente y por la confirmación REST', async () => {
    const harness = createHarness({ moduleEnabled: false });
    const pending = storePendingAction(harness, validProposal());

    const executed = harness.registry.execute(
      CONTEXT,
      ACTION_ID,
      validProposal(),
    );
    const confirmed = await harness.actions.confirm(USER_ID, pending.id);

    await expect(executed).rejects.toMatchObject({
      code: 'CAPABILITY_UNAVAILABLE',
    });
    expect(confirmed.outcome).toBe('FAILED');
    expect(confirmed.action.result).toEqual({
      ok: false,
      error: 'CAPABILITY_UNAVAILABLE',
    });
  });
});
