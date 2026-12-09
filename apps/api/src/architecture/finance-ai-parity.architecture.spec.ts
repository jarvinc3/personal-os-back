import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AiAction as StoredAiAction } from '@personal-os/database';
import type {
  AiActionPolicy,
  AiCapabilityDefinition,
  AiCapabilityDescriptor,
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
const CONTEXT: AiExecutionContext = {
  userId: USER_ID,
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ACCOUNT_ID = '22222222-2222-4222-8222-222222222222';
const CARD_ID = '33333333-3333-4333-8333-333333333333';
const CATEGORY_ID = '44444444-4444-4444-8444-444444444444';
const TRANSACTION_ID = '55555555-5555-4555-8555-555555555555';

type ParityCase = {
  capabilityId: string;
  method: 'get' | 'post' | 'patch' | 'delete';
  path: string;
  valid: JsonObject;
  invalid: JsonObject;
};

/**
 * Una fila por capacidad nueva: su ruta REST y una entrada válida y otra
 * inválida. La ruta se comprueba contra el contrato HTTP publicado.
 */
const PARITY: readonly ParityCase[] = [
  {
    capabilityId: 'finance_transaction_list',
    method: 'get',
    path: '/api/finance/transactions',
    valid: { month: '2026-12' },
    invalid: { month: '12-2026' },
  },
  {
    capabilityId: 'finance_transaction_get',
    method: 'get',
    path: '/api/finance/transactions/{id}',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'finance_account_list',
    method: 'get',
    path: '/api/finance/accounts',
    valid: {},
    invalid: { includeInactive: 'sí' },
  },
  {
    capabilityId: 'finance_card_list',
    method: 'get',
    path: '/api/finance/cards',
    valid: {},
    invalid: { includeInactive: 3 },
  },
  {
    capabilityId: 'finance_category_list',
    method: 'get',
    path: '/api/finance/categories',
    valid: { type: 'EXPENSE' },
    invalid: { type: 'OTRO' },
  },
  {
    capabilityId: 'finance_spending_by_category',
    method: 'get',
    path: '/api/finance/analytics/spending-by-category',
    valid: { month: '2026-12' },
    invalid: { month: 'julio' },
  },
  {
    capabilityId: 'finance_transaction_create',
    method: 'post',
    path: '/api/finance/transactions',
    valid: { type: 'DEBIT', amount: '450', accountId: ACCOUNT_ID },
    invalid: { type: 'DEBIT', amount: '0', accountId: ACCOUNT_ID },
  },
  {
    capabilityId: 'finance_transaction_update',
    method: 'patch',
    path: '/api/finance/transactions/{id}',
    valid: { transactionId: TRANSACTION_ID, categoryId: CATEGORY_ID },
    invalid: { transactionId: TRANSACTION_ID },
  },
  {
    capabilityId: 'finance_transaction_confirm',
    method: 'post',
    path: '/api/finance/transactions/{id}/confirm',
    valid: { transactionId: TRANSACTION_ID },
    invalid: { transactionId: 'confirmame' },
  },
  {
    capabilityId: 'finance_transfer_create',
    method: 'post',
    path: '/api/finance/transfers',
    valid: {
      fromAccountId: ACCOUNT_ID,
      toAccountId: OTHER_ACCOUNT_ID,
      amount: '1000',
    },
    invalid: {
      fromAccountId: ACCOUNT_ID,
      toAccountId: ACCOUNT_ID,
      amount: '1000',
    },
  },
  {
    capabilityId: 'finance_card_payment_create',
    method: 'post',
    path: '/api/finance/card-payments',
    valid: { fromAccountId: ACCOUNT_ID, cardId: CARD_ID, amount: '500' },
    invalid: { fromAccountId: ACCOUNT_ID, cardId: CARD_ID, amount: '-100' },
  },
  {
    capabilityId: 'finance_balance_adjust',
    method: 'post',
    path: '/api/finance/balance-adjustments',
    valid: { accountId: ACCOUNT_ID, balance: '1200' },
    invalid: { accountId: ACCOUNT_ID, cardId: CARD_ID, balance: '1200' },
  },
  {
    capabilityId: 'finance_category_create',
    method: 'post',
    path: '/api/finance/categories',
    valid: { name: 'Mascotas' },
    invalid: { name: '' },
  },
  {
    capabilityId: 'finance_budget_create',
    method: 'post',
    path: '/api/finance/budgets',
    valid: { categoryId: CATEGORY_ID, amountLimit: '8000', month: '2026-12' },
    invalid: { categoryId: CATEGORY_ID, amountLimit: '0', month: '2026-12' },
  },
];

const REVERSIBLE_CONFIRMATIONS = [
  'finance_transaction_create',
  'finance_transaction_update',
  'finance_transaction_confirm',
  'finance_transfer_create',
  'finance_card_payment_create',
  'finance_category_create',
  'finance_budget_create',
];

function createFakeFacade() {
  const transaction = {
    id: TRANSACTION_ID,
    accountId: ACCOUNT_ID,
    accountName: 'Ahorro',
    cardId: null,
    cardName: null,
    type: 'DEBIT',
    amount: '450',
    currency: 'DOP',
    status: 'CONFIRMED',
    merchant: 'Súper',
    description: null,
    notes: null,
    categoryId: CATEGORY_ID,
    transactionDate: '2026-12-05T14:30:00.000Z',
    transferToAccountName: null,
    transferToCardName: null,
  };
  return {
    getBaseCurrency: jest.fn().mockResolvedValue('DOP'),
    listAccounts: jest.fn().mockResolvedValue([
      {
        id: ACCOUNT_ID,
        name: 'Ahorro',
        institutionName: 'Banco Uno',
        type: 'SAVINGS',
        currency: 'DOP',
        balance: '1000.00',
        freeBalance: '1000.00',
        isActive: true,
      },
    ]),
    listCards: jest.fn().mockResolvedValue([]),
    listCategories: jest.fn().mockResolvedValue([
      {
        id: CATEGORY_ID,
        name: 'Súper',
        type: 'EXPENSE',
        parentId: null,
        isSystem: false,
      },
    ]),
    createTransaction: jest.fn().mockResolvedValue(transaction),
    getTransaction: jest.fn().mockResolvedValue(transaction),
    reverseTransaction: jest
      .fn()
      .mockResolvedValue({ ...transaction, status: 'REVERSED' }),
    unconfirmTransaction: jest
      .fn()
      .mockResolvedValue({ ...transaction, status: 'PENDING' }),
    updateTransaction: jest.fn().mockResolvedValue(transaction),
    confirmTransaction: jest.fn().mockResolvedValue(transaction),
    reverseTransfer: jest.fn().mockResolvedValue(undefined),
    createTransferTransaction: jest.fn(),
    createCardPayment: jest.fn(),
    adjustBalance: jest.fn(),
    createCategory: jest.fn(),
    deleteCategory: jest.fn(),
    createBudget: jest.fn(),
    deleteBudget: jest.fn(),
    getBudget: jest.fn(),
  };
}

type FakeRepository = {
  repository: AiActionsRepository;
  rows: Map<string, StoredAiAction>;
};

/** Repositorio en memoria: guarda las filas y hace las transiciones de estado. */
function createFakeActionsRepository(): FakeRepository {
  const rows = new Map<string, StoredAiAction>();
  let sequence = 0;

  const repository = {
    create(input: Record<string, unknown>) {
      sequence += 1;
      const action = {
        id: `action-${sequence}`,
        originType: (input.originType as string | undefined) ?? 'AGENT',
        originReference: (input.originReference as string | null) ?? null,
        conversationId: (input.conversationId as string | null) ?? null,
        userId: input.userId as string,
        actionType: input.actionType as string,
        targetModule: input.targetModule as string,
        actionVersion: (input.actionVersion as number | undefined) ?? null,
        groupId: (input.groupId as string | null) ?? null,
        payload: input.payload as Record<string, unknown>,
        policy: input.policy as AiActionPolicy,
        policyVersion: input.policyVersion as string,
        argumentDigest: input.argumentDigest as string,
        status: (input.status as StoredAiAction['status']) ?? 'PENDING',
        result: (input.result as Record<string, unknown> | null) ?? null,
        createdAt: new Date(),
        executedAt: null,
        confirmedAt: null,
        cancelledAt: null,
        undoneAt: null,
        undoPayload: null,
      } as unknown as StoredAiAction;
      rows.set(action.id, action);
      return Promise.resolve(action);
    },
    findById(id: string, userId: string) {
      const action = rows.get(id);
      return Promise.resolve(
        action && action.userId === userId ? action : null,
      );
    },
    findClaimedForExecution(input: { id: string; userId: string }) {
      const action = rows.get(input.id);
      return Promise.resolve(
        action && action.userId === input.userId ? action : null,
      );
    },
    claimForExecution(id: string, userId: string) {
      return Promise.resolve(transition({ id, userId, status: 'RUNNING' }));
    },
    updateStatus(
      id: string,
      userId: string,
      status: StoredAiAction['status'],
      result?: Record<string, unknown>,
    ) {
      const action = rows.get(id);
      if (!action || action.userId !== userId) {
        return Promise.resolve({ count: 0 });
      }
      rows.set(id, {
        ...action,
        status,
        result: result ?? null,
      } as unknown as StoredAiAction);
      return Promise.resolve({ count: 1 });
    },
    markUndone(input: {
      id: string;
      userId: string;
      undoPayload: Record<string, unknown>;
    }) {
      const action = rows.get(input.id);
      if (!action || action.userId !== input.userId || action.undoneAt) {
        return Promise.resolve(null);
      }
      const undone = {
        ...action,
        undoneAt: new Date(),
        undoPayload: input.undoPayload,
      } as unknown as StoredAiAction;
      rows.set(input.id, undone);
      return Promise.resolve(undone);
    },
    listForUser(userId: string) {
      return Promise.resolve(
        [...rows.values()].filter((action) => action.userId === userId),
      );
    },
  };

  function transition({
    id,
    userId,
    status,
  }: {
    id: string;
    userId: string;
    status: StoredAiAction['status'];
  }): StoredAiAction | null {
    const action = rows.get(id);
    if (!action || action.userId !== userId || action.status !== 'PENDING') {
      return null;
    }
    const moved = {
      ...action,
      status,
      executedAt: new Date(),
    } as unknown as StoredAiAction;
    rows.set(id, moved);
    return moved;
  }

  return { repository: repository as unknown as AiActionsRepository, rows };
}

function createHarness() {
  const facade = createFakeFacade();
  const { repository, rows } = createFakeActionsRepository();
  const registry = new AiCapabilityRegistry(repository);
  const provider = new FinanceAiCapabilities(
    { getAnalyticsSummary: jest.fn() } as never,
    {
      userModule: { findFirst: jest.fn().mockResolvedValue({ id: 'um-1' }) },
      user: { findUnique: jest.fn().mockResolvedValue({ timezone: 'UTC' }) },
    } as never,
    { lookup: jest.fn() } as never,
    facade as never,
  );
  registry.register(provider);

  return {
    registry,
    facade,
    rows,
    policy: new AiActionPolicyService(),
    actions: new AiActionsService(
      repository,
      new AiActionPolicyService(),
      registry,
      { get: () => 3 } as never,
      { forActions: jest.fn().mockResolvedValue(new Map()) } as never,
    ),
    definition: (capabilityId: string): AiCapabilityDefinition => {
      const definition = provider
        .describe()
        .find((candidate) => candidate.id === capabilityId);
      if (!definition) {
        throw new Error(`Finance no declara ${capabilityId}`);
      }
      return definition;
    },
    descriptor: (capabilityId: string): AiCapabilityDescriptor => {
      const descriptor = registry
        .discover('finance')
        .find((candidate) => candidate.id === capabilityId);
      if (!descriptor) {
        throw new Error(`Finance no publica ${capabilityId}`);
      }
      return descriptor;
    },
  };
}

type Harness = ReturnType<typeof createHarness>;

/** El código con el que el registro rechaza una entrada inválida. */
function invalidArgumentsCode({
  harness,
  capabilityId,
  invalid,
}: {
  harness: Harness;
  capabilityId: string;
  invalid: JsonObject;
}): string {
  try {
    harness.registry.validateInput(capabilityId, invalid);
    return 'ACCEPTED';
  } catch (error) {
    return (error as { code?: string }).code ?? 'UNKNOWN';
  }
}

/**
 * Una acción pendiente guardada con el payload inválido, como la que dejó una
 * versión anterior del esquema: la confirmación REST tiene que rechazarla con
 * el mismo motivo que el agente.
 */
function storePendingAction(
  harness: Harness,
  pending: { capabilityId: string; moduleSlug: string; payload: JsonObject },
): StoredAiAction {
  const action = {
    id: `stored-${pending.capabilityId}`,
    originType: 'AGENT_CONVERSATION',
    originReference: 'conversation-1',
    conversationId: 'conversation-1',
    userId: USER_ID,
    actionType: pending.capabilityId,
    targetModule: pending.moduleSlug,
    actionVersion: 1,
    groupId: null,
    payload: pending.payload,
    policy: 'CONFIRM_REQUIRED',
    policyVersion: AI_ACTION_POLICY_VERSION,
    argumentDigest: aiActionArgumentDigest(pending.payload),
    status: 'PENDING',
    result: null,
    createdAt: new Date(),
    executedAt: null,
    confirmedAt: null,
    cancelledAt: null,
    undoneAt: null,
    undoPayload: null,
  } as unknown as StoredAiAction;
  harness.rows.set(action.id, action);
  return action;
}

describe('paridad del lote 1 de Finanzas entre el agente y la API', () => {
  it('publica cada capacidad nueva con la ruta REST que ya existe', () => {
    const spec = JSON.parse(
      readFileSync(join(process.cwd(), 'swagger-spec.json'), 'utf8'),
    ) as { paths: Record<string, Record<string, unknown>> };

    for (const parity of PARITY) {
      expect({
        path: parity.path,
        hasMethod: Boolean(spec.paths[parity.path]?.[parity.method]),
      }).toEqual({
        path: parity.path,
        hasMethod: true,
      });
    }
  });

  it('declara título, reversibilidad y nivel de confirmación en cada capacidad', () => {
    const harness = createHarness();

    for (const parity of PARITY) {
      const descriptor = harness.descriptor(parity.capabilityId);
      expect(descriptor.title).toBeTruthy();
      if (descriptor.effect === 'READ') {
        expect(descriptor.reversibility).toBeUndefined();
        continue;
      }
      expect(descriptor).toMatchObject({
        reversibility: 'REVERSIBLE',
        confirmation: REVERSIBLE_CONFIRMATIONS.includes(parity.capabilityId)
          ? 'USER_PREFERENCE'
          : 'ALWAYS',
        undoable: true,
      });
    }
  });

  it('resuelve la confirmación con la preferencia y con el origen correo', () => {
    const harness = createHarness();

    for (const capabilityId of REVERSIBLE_CONFIRMATIONS) {
      const capability = harness.descriptor(capabilityId);
      expect({
        capabilityId,
        asked: harness.policy.decide({
          capability,
          confirmBeforeActions: true,
        }),
      }).toEqual({ capabilityId, asked: 'CONFIRM_REQUIRED' });
      expect({
        capabilityId,
        alone: harness.policy.decide({
          capability,
          confirmBeforeActions: false,
        }),
      }).toEqual({ capabilityId, alone: 'AUTO_ALLOWED' });
      expect({
        capabilityId,
        fromEmail: harness.policy.decide({
          capability,
          confirmBeforeActions: false,
          emailDerived: true,
        }),
      }).toEqual({ capabilityId, fromEmail: 'CONFIRM_REQUIRED' });
    }

    // Ajustar el saldo mueve dinero y siempre confirma, aunque el dueño apague
    // la confirmación de acciones (#618).
    expect(
      harness.policy.decide({
        capability: harness.descriptor('finance_balance_adjust'),
        confirmBeforeActions: false,
      }),
    ).toBe('CONFIRM_REQUIRED');
  });

  it('rechaza la misma entrada inválida por el agente y por la confirmación REST', async () => {
    const harness = createHarness();

    for (const parity of PARITY) {
      const capability = harness.descriptor(parity.capabilityId);
      expect(() =>
        harness.registry.validateInput(parity.capabilityId, parity.valid),
      ).not.toThrow();
      expect(
        invalidArgumentsCode({
          harness,
          capabilityId: parity.capabilityId,
          invalid: parity.invalid,
        }),
      ).toBe('CAPABILITY_INVALID_ARGUMENTS');

      // Una lectura no crea acciones: la ruta REST valida con su DTO y el
      // agente con el mismo esquema, sin pasar por la confirmación.
      if (capability.effect === 'READ') {
        continue;
      }

      const proposal = await harness.actions.propose({
        ctx: CONTEXT,
        capability,
        rawArguments: parity.invalid,
        origin: {
          type: 'AGENT_CONVERSATION',
          reference: 'conversation-1:invocation-1:call-1',
          conversationId: 'conversation-1',
        },
      });
      expect({
        capabilityId: parity.capabilityId,
        outcome: proposal.outcome,
        error: proposal.action.result,
      }).toEqual({
        capabilityId: parity.capabilityId,
        outcome: 'FAILED',
        error: { ok: false, error: 'CAPABILITY_INVALID_ARGUMENTS' },
      });

      const pending = storePendingAction(harness, {
        capabilityId: parity.capabilityId,
        moduleSlug: capability.moduleSlug,
        payload: parity.invalid,
      });
      const confirmed = await harness.actions.confirm(USER_ID, pending.id);
      expect({
        capabilityId: parity.capabilityId,
        confirmed: confirmed.action.result,
      }).toEqual({
        capabilityId: parity.capabilityId,
        confirmed: proposal.action.result,
      });
    }
  });

  it('propone, confirma y deshace un gasto sin borrar el original', async () => {
    const harness = createHarness();
    const capability = harness.descriptor('finance_transaction_create');

    const proposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability,
      rawArguments: {
        type: 'DEBIT',
        amount: '450',
        accountId: ACCOUNT_ID,
        merchant: 'Súper',
        categoryId: CATEGORY_ID,
      },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:invocation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(harness.facade.createTransaction).not.toHaveBeenCalled();

    const confirmed = await harness.actions.confirm(
      USER_ID,
      proposal.action.id,
    );
    expect(confirmed.outcome).toBe('EXECUTED');
    expect(harness.facade.createTransaction).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ accountId: ACCOUNT_ID, amount: 450 }),
      'AI',
    );

    const undone = await harness.actions.undo(USER_ID, proposal.action.id);
    expect(undone.outcome).toBe('UNDONE');
    expect(harness.facade.reverseTransaction).toHaveBeenCalledWith(
      USER_ID,
      TRANSACTION_ID,
    );
    // El original se conserva: deshacer reversa, nunca borra.
    expect(harness.facade).not.toHaveProperty('deleteTransaction');
  });
});
