import {
  AI_ACTION_POLICY_VERSION,
  AiCapabilityError,
  type AiCapabilityDescriptor,
  type AiCapabilityRegistryPort,
  type AiActionPolicy,
} from '@personal-os/contracts';
import type { AiActionStatus } from '@personal-os/database';
import { AiActionsRepository } from '../infrastructure/ai-actions.repository';
import { AiActionsService } from './ai-actions.service';
import { AiActionPolicyService } from './ai-action-policy.service';
import { aiActionArgumentDigest } from './ai-action-argument-digest';

type MemoryAction = {
  id: string;
  userId: string;
  actionType: string;
  targetModule: string;
  originType: string;
  originReference: string | null;
  payload: Record<string, unknown>;
  preview: Record<string, unknown> | null;
  policy: AiActionPolicy;
  policyVersion: string;
  argumentDigest: string;
  status: AiActionStatus;
  result: Record<string, unknown> | null;
  provider: string | null;
  model: string | null;
  conversationId: string | null;
  actionVersion: number | null;
  groupId: string | null;
  createdAt: Date;
  executedAt: Date | null;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  undoneAt: Date | null;
  undoPayload: Record<string, unknown> | null;
};

function setup(
  policy: AiCapabilityDescriptor['actionPolicy'] = 'CONFIRM_REQUIRED',
  options: {
    confirmation?: AiCapabilityDescriptor['confirmation'];
    confirmBeforeActions?: boolean;
    undoable?: boolean;
  } = {},
) {
  const rows = new Map<string, MemoryAction>();
  let id = 0;
  const repository = {
    create: jest.fn(async (input: Record<string, unknown>) => {
      await Promise.resolve();
      id += 1;
      const action: MemoryAction = {
        id: `action-${id}`,
        userId: input.userId as string,
        actionType: input.actionType as string,
        targetModule: input.targetModule as string,
        originType: (input.originType as string | undefined) ?? 'AGENT',
        originReference: input.originReference as string,
        payload: input.payload as Record<string, unknown>,
        preview: (input.preview as Record<string, unknown> | undefined) ?? null,
        policy: input.policy as MemoryAction['policy'],
        policyVersion: input.policyVersion as string,
        argumentDigest: input.argumentDigest as string,
        status: (input.status as MemoryAction['status']) ?? 'PENDING',
        result: (input.result as MemoryAction['result']) ?? null,
        provider: (input.provider as string | undefined) ?? null,
        model: (input.model as string | undefined) ?? null,
        conversationId: (input.conversationId as string | undefined) ?? null,
        actionVersion: (input.actionVersion as number | undefined) ?? null,
        groupId: (input.groupId as string | undefined) ?? null,
        createdAt: new Date('2026-11-02T10:00:00Z'),
        executedAt: null,
        confirmedAt: null,
        cancelledAt: null,
        undoneAt: null,
        undoPayload: null,
      };
      rows.set(action.id, action);
      return action;
    }),
    findById: jest.fn(async (actionId: string, userId: string) => {
      await Promise.resolve();
      const action = rows.get(actionId);
      return action?.userId === userId ? action : null;
    }),
    listForUser: jest.fn(async (userId: string) =>
      Promise.resolve(
        [...rows.values()].filter((action) => action.userId === userId),
      ),
    ),
    claimForExecution: jest.fn(async (actionId: string, userId: string) => {
      await Promise.resolve();
      const action = rows.get(actionId);
      if (!action || action.userId !== userId || action.status !== 'PENDING') {
        return null;
      }
      action.status = 'RUNNING';
      action.executedAt = new Date();
      return action;
    }),
    claimForCancel: jest.fn(async (actionId: string, userId: string) => {
      await Promise.resolve();
      const action = rows.get(actionId);
      if (!action || action.userId !== userId || action.status !== 'PENDING') {
        return null;
      }
      action.status = 'CANCELLED';
      action.executedAt = new Date();
      return action;
    }),
    cancelPendingInGroup: jest.fn(
      async ({
        groupId,
        userId,
        exceptActionId,
      }: {
        groupId: string;
        userId: string;
        exceptActionId: string;
      }) => {
        await Promise.resolve();
        let cancelled = 0;
        for (const action of rows.values()) {
          if (
            action.groupId !== groupId ||
            action.userId !== userId ||
            action.status !== 'PENDING' ||
            action.id === exceptActionId
          ) {
            continue;
          }
          action.status = 'CANCELLED';
          action.cancelledAt = new Date();
          cancelled += 1;
        }
        return cancelled;
      },
    ),
    updateStatus: jest.fn(
      async (
        actionId: string,
        userId: string,
        status: MemoryAction['status'],
        result?: Record<string, unknown>,
      ) => {
        await Promise.resolve();
        const action = rows.get(actionId);
        if (
          !action ||
          action.userId !== userId ||
          action.status !== 'RUNNING'
        ) {
          return { count: 0 };
        }
        action.status = status;
        action.result = result ?? null;
        action.executedAt = new Date();
        return { count: 1 };
      },
    ),
    replacePreview: jest.fn(
      async ({
        id: actionId,
        userId,
        preview,
      }: {
        id: string;
        userId: string;
        preview: Record<string, unknown>;
      }) => {
        await Promise.resolve();
        const action = rows.get(actionId);
        if (
          !action ||
          action.userId !== userId ||
          action.status !== 'PENDING'
        ) {
          return null;
        }
        action.preview = preview;
        return action;
      },
    ),
    failPending: jest.fn(
      async ({
        id: actionId,
        userId,
        error,
      }: {
        id: string;
        userId: string;
        error: string;
      }) => {
        await Promise.resolve();
        const action = rows.get(actionId);
        if (
          !action ||
          action.userId !== userId ||
          action.status !== 'PENDING'
        ) {
          return null;
        }
        action.status = 'FAILED';
        action.result = { ok: false, error };
        return action;
      },
    ),
    markUndone: jest.fn(
      async ({
        id: actionId,
        userId,
        undoPayload,
      }: {
        id: string;
        userId: string;
        undoPayload: Record<string, unknown>;
      }) => {
        await Promise.resolve();
        const action = rows.get(actionId);
        if (
          !action ||
          action.userId !== userId ||
          action.status !== 'SUCCESS' ||
          action.undoneAt
        ) {
          return null;
        }
        action.undoneAt = new Date();
        action.undoPayload = undoPayload;
        return action;
      },
    ),
  };
  const descriptor: AiCapabilityDescriptor = {
    id: 'finance.update_budget',
    moduleSlug: 'finance',
    version: 1,
    description: 'Actualiza un presupuesto',
    inputSchema: { type: 'object' },
    outputSchema: { type: 'object' },
    effect: 'WRITE',
    actionPolicy: policy,
    undoable: options.undoable ?? true,
    ...(options.confirmation
      ? {
          reversibility: 'REVERSIBLE' as const,
          confirmation: options.confirmation,
        }
      : {}),
  };
  const capabilities: jest.Mocked<AiCapabilityRegistryPort> = {
    register: jest.fn(),
    discover: jest.fn().mockReturnValue([descriptor]),
    validateInput: jest.fn((_capabilityId, args) => args as never),
    execute: jest.fn().mockResolvedValue({ budgetId: 'budget-1' }),
    undoCheck: jest.fn().mockResolvedValue(null),
    undoCheckBatch: jest
      .fn()
      .mockImplementation(
        (
          _ctx: unknown,
          _capabilityId: string,
          items: readonly { actionId: string }[],
        ) => new Map(items.map((item) => [item.actionId, null] as const)),
      ),
    undo: jest.fn().mockResolvedValue({ undone: { budgetId: 'budget-1' } }),
    preview: jest.fn().mockResolvedValue(null),
    readContext: jest.fn(),
    listEntityOptions: jest.fn().mockResolvedValue(null),
  };
  const config = { get: jest.fn().mockReturnValue(3) };
  const users = {
    findById: jest.fn().mockResolvedValue({
      preferences: {
        ai: { confirmBeforeActions: options.confirmBeforeActions ?? true },
      },
      locale: 'es-DO',
      timezone: 'America/Santo_Domingo',
    }),
  };
  const sources = {
    forActions: jest.fn().mockResolvedValue(new Map()),
  };
  const service = new AiActionsService(
    repository as unknown as AiActionsRepository,
    new AiActionPolicyService(),
    capabilities,
    config as never,
    sources as never,
    users as never,
  );
  const ctx = {
    userId: 'user-1',
    invocationId: 'invocation-1',
    correlationId: 'conversation-1',
  };
  return {
    service,
    repository,
    capabilities,
    config,
    descriptor,
    ctx,
    rows,
    sources,
  };
}

describe('AiActionsService', () => {
  it('aplica sola una escritura reversible cuando el dueño apagó la confirmación', async () => {
    const { service, ctx, descriptor } = setup('CONFIRM_REQUIRED', {
      confirmation: 'USER_PREFERENCE',
      confirmBeforeActions: false,
    });

    const proposal = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
    });

    expect(proposal.outcome).toBe('EXECUTED');
    expect(proposal.action.status).toBe('SUCCESS');
  });

  it('deja pendiente la escritura reversible cuando el dueño pide confirmar', async () => {
    const { service, ctx, descriptor } = setup('CONFIRM_REQUIRED', {
      confirmation: 'USER_PREFERENCE',
      confirmBeforeActions: true,
    });

    const proposal = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
    });

    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(proposal.action.status).toBe('PENDING');
  });

  it('no aplica sola una escritura irreversible aunque el dueño apague la confirmación', async () => {
    const { service, ctx, descriptor } = setup('CONFIRM_REQUIRED', {
      confirmation: 'ALWAYS',
      confirmBeforeActions: false,
    });

    const proposal = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
    });

    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(proposal.action.status).toBe('PENDING');
  });

  it('deja una CONFIRM_REQUIRED pendiente sin tocar el proveedor', async () => {
    const { service, capabilities, ctx, repository, descriptor } = setup();
    const proposal = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
    });

    expect(proposal).toMatchObject({
      outcome: 'PENDING_CONFIRMATION',
      action: {
        policy: 'CONFIRM_REQUIRED',
        status: 'PENDING',
        conversationId: 'conversation-1',
        actionVersion: 1,
        argumentDigest: aiActionArgumentDigest({ budgetId: 'budget-1' }),
      },
    });
    expect(repository.create.mock.calls[0]?.[0]).toMatchObject({
      userId: 'user-1',
      policyVersion: AI_ACTION_POLICY_VERSION,
    });
    expect(capabilities.execute.mock.calls).toHaveLength(0);
  });

  it('guarda el proveedor y el modelo que propusieron la acción', async () => {
    const { service, ctx, repository, descriptor } = setup();
    const proposal = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
      model: { provider: 'Groq', model: 'qwen/qwen3.8-27b' },
    });

    expect(repository.create.mock.calls[0]?.[0]).toMatchObject({
      provider: 'Groq',
      model: 'qwen/qwen3.8-27b',
    });
    expect(proposal.action).toMatchObject({
      provider: 'Groq',
      model: 'qwen/qwen3.8-27b',
    });
  });

  it('sin llamada registrada publica el modelo en nulo', async () => {
    const { service, ctx, descriptor } = setup();
    const proposal = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
    });

    expect(proposal.action).toMatchObject({ provider: null, model: null });
  });

  it('ejecuta AUTO_ALLOWED pasando por un claim y registra su resultado', async () => {
    const { service, capabilities, ctx, descriptor } = setup('AUTO_ALLOWED');
    const proposal = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
    });

    expect(proposal).toMatchObject({
      outcome: 'EXECUTED',
      action: {
        policy: 'AUTO_ALLOWED',
        status: 'SUCCESS',
        result: { ok: true, data: { budgetId: 'budget-1' } },
      },
    });
    expect(capabilities.execute.mock.calls[0]).toEqual([
      expect.objectContaining({
        userId: 'user-1',
        authorization: expect.objectContaining({
          decision: 'AUTO_ALLOWED',
          argumentDigest: aiActionArgumentDigest({ budgetId: 'budget-1' }),
        }),
      }),
      'finance.update_budget',
      { budgetId: 'budget-1' },
    ]);
  });

  it('audita una acción FORBIDDEN y no la ejecuta', async () => {
    const { service, capabilities, ctx, descriptor } = setup('FORBIDDEN');
    const proposal = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
    });

    expect(proposal).toMatchObject({
      outcome: 'FORBIDDEN',
      action: {
        policy: 'FORBIDDEN',
        status: 'FAILED',
        result: { ok: false, error: 'ACTION_FORBIDDEN' },
      },
    });
    expect(capabilities.execute.mock.calls).toHaveLength(0);
  });

  it('dos confirmaciones concurrentes producen una sola ejecución; la repetida queda informada', async () => {
    const { service, capabilities, ctx, descriptor } = setup();
    const pending = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    let resolveExecution!: (value: { budgetId: string }) => void;
    capabilities.execute.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveExecution = resolve;
        }) as never,
    );

    const first = service.confirm('user-1', pending.action.id);
    await Promise.resolve();
    const second = await service.confirm('user-1', pending.action.id);
    resolveExecution({ budgetId: 'budget-1' });
    const firstResult = await first;
    const third = await service.confirm('user-1', pending.action.id);

    expect(firstResult.outcome).toBe('EXECUTED');
    expect(second.outcome).toBe('ALREADY_CLAIMED');
    expect(third.outcome).toBe('ALREADY_EXECUTED');
    expect(capabilities.execute.mock.calls).toHaveLength(1);
  });

  it('no permite confirmar una acción de otro usuario', async () => {
    const { service, ctx, descriptor } = setup();
    const pending = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
    });

    await expect(
      service.confirm('user-2', pending.action.id),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('devuelve una acción propia con su estado actual', async () => {
    const { service, ctx, descriptor } = setup();
    const pending = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    await service.cancel('user-1', pending.action.id);

    const found = await service.find('user-1', pending.action.id);

    expect(found).toMatchObject({ id: pending.action.id, status: 'CANCELLED' });
  });

  it('no devuelve la acción de otro usuario ni una que no existe', async () => {
    const { service, ctx, descriptor } = setup();
    const pending = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
    });

    await expect(
      service.find('user-2', pending.action.id),
    ).rejects.toMatchObject({ status: 404 });
    await expect(service.find('user-1', 'missing')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('falla cerrado si el payload guardado ya no coincide con su digest', async () => {
    const { service, capabilities, ctx, descriptor, rows } = setup();
    const pending = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    const stored = rows.get(pending.action.id);
    if (!stored) {
      throw new Error('La propuesta no quedó guardada');
    }
    stored.payload = { budgetId: 'budget-2' };

    const confirmation = await service.confirm('user-1', pending.action.id);

    expect(confirmation).toMatchObject({
      outcome: 'FAILED',
      action: {
        status: 'FAILED',
        result: { ok: false, error: 'ACTION_PAYLOAD_INTEGRITY_FAILED' },
      },
    });
    expect(capabilities.execute.mock.calls).toHaveLength(0);
  });

  it('falla cerrado si la política de la capacidad cambió desde la propuesta', async () => {
    const { service, capabilities, ctx, descriptor, repository } = setup();
    const pending = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    capabilities.discover.mockReturnValue([
      { ...descriptor, actionPolicy: 'AUTO_ALLOWED' },
    ]);

    const confirmation = await service.confirm('user-1', pending.action.id);

    expect(confirmation).toMatchObject({
      outcome: 'FAILED',
      action: { result: { ok: false, error: 'ACTION_POLICY_CHANGED' } },
    });
    expect(capabilities.execute.mock.calls).toHaveLength(0);
    expect(repository.updateStatus).toHaveBeenCalledTimes(1);
  });
});

describe('AiActionsService: deshacer', () => {
  const DAY_MS = 24 * 60 * 60 * 1000;

  /** Una acción ya aplicada, como la deja una confirmación con el dueño. */
  async function applied({ undoable = true }: { undoable?: boolean } = {}) {
    const harness = setup('CONFIRM_REQUIRED', {
      confirmation: 'USER_PREFERENCE',
      confirmBeforeActions: false,
      undoable,
    });
    const proposal = await harness.service.propose({
      ctx: harness.ctx,
      capability: harness.descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
    });
    return { ...harness, proposal };
  }

  it('aplica la inversa y deja la acción como deshecha', async () => {
    const { service, capabilities, proposal } = await applied();

    const result = await service.undo('user-1', proposal.action.id);

    expect(result.outcome).toBe('UNDONE');
    expect(result.action).toMatchObject({
      id: proposal.action.id,
      status: 'SUCCESS',
      outcome: 'UNDONE',
      undoable: false,
      undoBlockedCode: 'UNDO_ALREADY_DONE',
      undoBlockedReason: 'La acción ya se deshizo.',
    });
    expect(result.action.undoneAt).toBeInstanceOf(Date);
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(capabilities.undo).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1' }),
      'finance.update_budget',
      expect.objectContaining({
        payload: { budgetId: 'budget-1' },
        appliedResult: { budgetId: 'budget-1' },
      }),
    );
  });

  it('no deshace fuera de la ventana de 3 días', async () => {
    const { service, capabilities, proposal, rows } = await applied();
    const stored = rows.get(proposal.action.id);
    stored!.executedAt = new Date(Date.now() - 3 * DAY_MS - 60_000);

    await expect(
      service.undo('user-1', proposal.action.id),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        code: 'ACTION_NOT_UNDOABLE',
        reason: 'UNDO_WINDOW_EXPIRED',
        message: 'El plazo para deshacer venció.',
      },
    });
    expect(capabilities.undo.mock.calls).toHaveLength(0);
  });

  it('no deshace si el registro cambió después', async () => {
    const { service, capabilities, proposal, repository } = await applied();
    capabilities.undo.mockResolvedValue({ blocked: 'UNDO_TARGET_CHANGED' });

    await expect(
      service.undo('user-1', proposal.action.id),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        reason: 'UNDO_TARGET_CHANGED',
        message: 'El registro cambió después de aplicar la acción.',
      },
    });
    expect(repository.markUndone).not.toHaveBeenCalled();
  });

  it('no deshace una acción irreversible', async () => {
    const { service, capabilities, proposal } = await applied({
      undoable: false,
    });

    await expect(
      service.undo('user-1', proposal.action.id),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        reason: 'UNDO_IRREVERSIBLE',
        message: 'La acción es irreversible.',
      },
    });
    expect(capabilities.undo.mock.calls).toHaveLength(0);
  });

  it('deshacer dos veces no repite el efecto', async () => {
    const { service, capabilities, proposal } = await applied();

    await service.undo('user-1', proposal.action.id);
    const repeated = await service.undo('user-1', proposal.action.id);

    expect(repeated.outcome).toBe('ALREADY_UNDONE');
    expect(capabilities.undo.mock.calls).toHaveLength(1);
  });

  it('no deshace la acción de otro usuario', async () => {
    const { service, proposal } = await applied();

    await expect(
      service.undo('user-2', proposal.action.id),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('el historial dice si se puede deshacer, por qué no y el texto legible', async () => {
    const { service, proposal } = await applied();

    const [listed] = await service.listForUser('user-1', {
      limit: 20,
      after: null,
    });

    expect(listed).toMatchObject({
      id: proposal.action.id,
      outcome: 'EXECUTED',
      undoable: true,
      undoBlockedCode: null,
      undoBlockedReason: null,
      title: 'Acción del agente',
      source: null,
    });
  });

  it('el historial avisa cuando el registro cambió después', async () => {
    const { service, capabilities, proposal } = await applied();
    capabilities.undoCheckBatch.mockResolvedValue(
      new Map([[proposal.action.id, 'UNDO_TARGET_CHANGED'] as const]),
    );

    const [listed] = await service.listForUser('user-1', {
      limit: 20,
      after: null,
    });

    expect(listed).toMatchObject({
      undoable: false,
      undoBlockedCode: 'UNDO_TARGET_CHANGED',
      undoBlockedReason: 'El registro cambió después de aplicar la acción.',
    });
  });

  it('el historial no se cae si el módulo no responde la comprobación', async () => {
    const { service, capabilities } = await applied();
    capabilities.undoCheckBatch.mockRejectedValue(new Error('módulo caído'));

    const [listed] = await service.listForUser('user-1', {
      limit: 20,
      after: null,
    });

    expect(listed).toMatchObject({
      undoable: false,
      undoBlockedCode: 'UNDO_CHECK_FAILED',
    });
  });

  it('comprueba la página con una sola consulta por capacidad', async () => {
    const { service, capabilities, ctx, descriptor } = await applied();
    for (const budgetId of ['budget-2', 'budget-3']) {
      await service.propose({
        ctx,
        capability: descriptor,
        rawArguments: { budgetId },
        origin: {
          type: 'AGENT_CONVERSATION',
          reference: `conversation-1:${budgetId}`,
        },
      });
    }

    const listed = await service.listForUser('user-1', {
      limit: 20,
      after: null,
    });

    expect(listed).toHaveLength(3);
    expect(capabilities.undoCheckBatch.mock.calls).toHaveLength(1);
    expect(capabilities.undoCheck.mock.calls).toHaveLength(0);
    expect(capabilities.undoCheckBatch.mock.calls[0][2]).toHaveLength(3);
  });

  it('no consulta el módulo por una acción que no se puede deshacer', async () => {
    const { service, capabilities } = await applied({ undoable: false });

    const [listed] = await service.listForUser('user-1', {
      limit: 20,
      after: null,
    });

    expect(listed).toMatchObject({
      undoable: false,
      undoBlockedCode: 'UNDO_IRREVERSIBLE',
    });
    expect(capabilities.undoCheckBatch.mock.calls).toHaveLength(0);
    expect(capabilities.undoCheck.mock.calls).toHaveLength(0);
  });

  it('pasa al repositorio la página y los filtros pedidos', async () => {
    const { service, repository } = setup();
    const after = {
      createdAt: new Date('2026-11-02T10:00:00Z'),
      id: 'action-1',
    };
    const from = new Date('2026-11-01T00:00:00Z');
    const to = new Date('2026-11-30T23:59:59.999Z');

    await service.listForUser('user-1', {
      limit: 5,
      after,
      module: 'finance',
      state: 'failed',
      from,
      to,
    });

    expect(repository.listForUser).toHaveBeenCalledWith('user-1', {
      limit: 5,
      after,
      module: 'finance',
      state: 'failed',
      from,
      to,
    });
  });

  it('publica la fuente mínima del correo en el historial y el detalle', async () => {
    const { service, sources, ctx, descriptor } = setup();
    const source = {
      subject: 'Cargo en tu tarjeta',
      sender: 'alertas@banco.test',
      receivedAt: new Date('2026-11-02T09:00:00Z'),
      link: 'https://web.test/intelligence?sheet=intelligence-message&sheetId=email-1',
    };
    sources.forActions.mockResolvedValue(new Map([['action-1', source]]));

    await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: { type: 'AGENT_SUGGESTION', reference: 'suggestion-1' },
    });
    const [listed] = await service.listForUser('user-1', {
      limit: 20,
      after: null,
    });
    const detail = await service.findView('user-1', 'action-1');

    expect(listed.source).toEqual(source);
    expect(detail.source).toEqual(source);
  });

  it('publica el origen en categorías para el dueño', async () => {
    const { service, ctx, descriptor } = setup();

    await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: { type: 'AGENT_EMAIL', reference: 'email-1' },
    });
    const [listed] = await service.listForUser('user-1', {
      limit: 20,
      after: null,
    });

    expect(listed.origin).toBe('email');
  });
});

describe('AiActionsService con acciones de origen correo', () => {
  it('deja pendiente una escritura que el dueño dejó en automático', async () => {
    const { service, ctx, descriptor, capabilities } = setup(
      'CONFIRM_REQUIRED',
      { confirmation: 'USER_PREFERENCE', confirmBeforeActions: false },
    );

    const proposal = await service.proposeFromEmail({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      emailMessageId: 'email-1',
    });

    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(proposal.action).toMatchObject({
      originType: 'AGENT_EMAIL',
      originReference: 'email-1',
      policy: 'CONFIRM_REQUIRED',
      status: 'PENDING',
    });
    expect(capabilities.execute.mock.calls).toHaveLength(0);
  });

  it('también deja pendiente una capacidad que solo declara AUTO_ALLOWED', async () => {
    const { service, ctx, descriptor, capabilities } = setup('AUTO_ALLOWED', {
      confirmBeforeActions: false,
    });

    const proposal = await service.proposeFromEmail({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      emailMessageId: 'email-1',
    });

    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(proposal.action.policy).toBe('CONFIRM_REQUIRED');
    expect(capabilities.execute.mock.calls).toHaveLength(0);
  });

  it('el mismo correo con política FORBIDDEN sigue bloqueado', async () => {
    const { service, ctx, descriptor, capabilities } = setup('FORBIDDEN', {
      confirmBeforeActions: false,
    });

    const proposal = await service.proposeFromEmail({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      emailMessageId: 'email-1',
    });

    expect(proposal.outcome).toBe('FORBIDDEN');
    expect(proposal.action).toMatchObject({
      originType: 'AGENT_EMAIL',
      policy: 'FORBIDDEN',
      status: 'FAILED',
    });
    expect(capabilities.execute.mock.calls).toHaveLength(0);
  });

  it('una propuesta del chat sin correo sigue aplicándose sola con la preferencia apagada', async () => {
    const { service, ctx, descriptor, capabilities } = setup(
      'CONFIRM_REQUIRED',
      { confirmation: 'USER_PREFERENCE', confirmBeforeActions: false },
    );

    const proposal = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: {
        type: 'AGENT_CONVERSATION',
        reference: 'conversation-1:call-1',
        conversationId: 'conversation-1',
      },
    });

    expect(proposal.outcome).toBe('EXECUTED');
    expect(proposal.action.policy).toBe('AUTO_ALLOWED');
    expect(capabilities.execute.mock.calls).toHaveLength(1);
  });
});

describe('AiActionsService: pasos entre módulos', () => {
  const ORIGIN = {
    type: 'AGENT_CONVERSATION',
    reference: 'conversation-1:call-1',
    conversationId: 'conversation-1',
  };

  function groupStepsFor(descriptor: AiCapabilityDescriptor) {
    const agenda = {
      ...descriptor,
      id: 'agenda.create_task',
      moduleSlug: 'agenda',
    };
    const health = {
      ...descriptor,
      id: 'health.log_measure',
      moduleSlug: 'health',
    };
    return {
      agenda,
      health,
      steps: [
        { capability: descriptor, rawArguments: { budgetId: 'budget-1' } },
        { capability: agenda, rawArguments: { title: 'Pagar la luz' } },
        { capability: health, rawArguments: { metric: 'peso' } },
      ],
    };
  }

  it('registra un paso por módulo con el mismo grupo', async () => {
    const { service, capabilities, ctx, descriptor, rows } = setup();
    const { agenda, steps } = groupStepsFor(descriptor);
    capabilities.discover.mockReturnValue([descriptor, agenda]);

    const results = await service.proposeGroup({
      ctx,
      origin: ORIGIN,
      steps: steps.slice(0, 2),
    });

    expect(results.map((result) => result.outcome)).toEqual([
      'PENDING_CONFIRMATION',
      'PENDING_CONFIRMATION',
    ]);
    expect(results[0].action.groupId).toEqual(expect.any(String));
    expect(results[1].action.groupId).toBe(results[0].action.groupId);
    expect(results.map((result) => result.action.targetModule)).toEqual([
      'finance',
      'agenda',
    ]);
    expect(rows.size).toBe(2);
  });

  it('cancela los pendientes y para el grupo cuando un paso falla al proponerse', async () => {
    const { service, capabilities, ctx, descriptor, rows } = setup();
    const { agenda, health, steps } = groupStepsFor(descriptor);
    capabilities.discover.mockReturnValue([descriptor, agenda, health]);
    capabilities.validateInput.mockImplementation((capabilityId, args) => {
      if (capabilityId === agenda.id) {
        throw new AiCapabilityError(
          'CAPABILITY_INVALID_ARGUMENTS',
          'La tarea no tiene título',
        );
      }
      return args as never;
    });

    const results = await service.proposeGroup({ ctx, origin: ORIGIN, steps });

    expect(results.map((result) => result.outcome)).toEqual([
      'PENDING_CONFIRMATION',
      'FAILED',
    ]);
    const [first, second] = [...rows.values()];
    expect(first.status).toBe('CANCELLED');
    expect(second.status).toBe('FAILED');
    expect(first.groupId).toBe(second.groupId);
    expect(rows.size).toBe(2);
  });

  it('conserva lo aplicado y detiene el grupo cuando un paso falla al ejecutarse', async () => {
    const { service, capabilities, ctx, descriptor, rows } =
      setup('AUTO_ALLOWED');
    const { agenda, health, steps } = groupStepsFor(descriptor);
    capabilities.discover.mockReturnValue([descriptor, agenda, health]);
    capabilities.execute.mockImplementation((_ctx, capabilityId) => {
      if (capabilityId === agenda.id) {
        return Promise.reject(
          new AiCapabilityError(
            'CAPABILITY_EXECUTION_FAILED',
            'Agenda no responde',
          ),
        );
      }
      return Promise.resolve({ budgetId: 'budget-1' });
    });

    const results = await service.proposeGroup({ ctx, origin: ORIGIN, steps });

    expect(results.map((result) => result.outcome)).toEqual([
      'EXECUTED',
      'FAILED',
    ]);
    const [first, second] = [...rows.values()];
    expect(first.status).toBe('SUCCESS');
    expect(second.status).toBe('FAILED');
    expect(rows.size).toBe(2);
  });

  it('cancela los pendientes del grupo cuando un paso confirmado falla', async () => {
    const { service, capabilities, ctx, descriptor, rows } = setup();
    const { agenda, steps } = groupStepsFor(descriptor);
    capabilities.discover.mockReturnValue([descriptor, agenda]);
    capabilities.execute.mockRejectedValue(
      new AiCapabilityError(
        'CAPABILITY_EXECUTION_FAILED',
        'Agenda no responde',
      ),
    );

    const results = await service.proposeGroup({
      ctx,
      origin: ORIGIN,
      steps: steps.slice(0, 2),
    });

    await service.confirm(ctx.userId, results[1].action.id);

    expect(rows.get(results[0].action.id)?.status).toBe('CANCELLED');
    expect(rows.get(results[1].action.id)?.status).toBe('FAILED');
  });

  it('publica el grupo en el historial y en el detalle', async () => {
    const { service, capabilities, ctx, descriptor } = setup();
    const { agenda, steps } = groupStepsFor(descriptor);
    capabilities.discover.mockReturnValue([descriptor, agenda]);
    const results = await service.proposeGroup({
      ctx,
      origin: ORIGIN,
      steps: steps.slice(0, 2),
    });

    const history = await service.listForUser(ctx.userId, {
      limit: 20,
      after: null,
    });
    const detail = await service.findView(ctx.userId, results[0].action.id);

    expect(history.map((action) => action.groupId)).toEqual([
      results[0].action.groupId,
      results[1].action.groupId,
    ]);
    expect(detail.groupId).toBe(results[0].action.groupId);
  });

  it('no devuelve un paso de otro usuario aunque comparta el grupo', async () => {
    const { service, capabilities, ctx, descriptor } = setup();
    const { agenda, steps } = groupStepsFor(descriptor);
    capabilities.discover.mockReturnValue([descriptor, agenda]);
    const results = await service.proposeGroup({
      ctx,
      origin: ORIGIN,
      steps: steps.slice(0, 2),
    });

    await expect(
      service.findView('user-2', results[0].action.id),
    ).rejects.toThrow('Acción no encontrada');
  });

  it('deshacer un paso no cambia los demás del grupo', async () => {
    const { service, capabilities, ctx, descriptor, rows } =
      setup('AUTO_ALLOWED');
    const { agenda, steps } = groupStepsFor(descriptor);
    capabilities.discover.mockReturnValue([descriptor, agenda]);
    const results = await service.proposeGroup({
      ctx,
      origin: ORIGIN,
      steps: steps.slice(0, 2),
    });

    const undone = await service.undo(ctx.userId, results[0].action.id);

    expect(undone.outcome).toBe('UNDONE');
    expect(rows.get(results[1].action.id)?.status).toBe('SUCCESS');
    expect(rows.get(results[1].action.id)?.undoneAt).toBeNull();
  });

  it('guarda la vista previa de lo que la acción va a afectar', async () => {
    const { service, capabilities, ctx, descriptor } = setup(
      'CONFIRM_REQUIRED',
      { confirmation: 'ALWAYS' },
    );
    capabilities.preview.mockResolvedValue({
      summary: 'Se borra la cuenta Ahorro',
      total: 3,
      examples: [{ label: 'Ahorro' }],
      warnings: ['No se puede deshacer.'],
    });

    const proposal = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: ORIGIN,
    });

    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(proposal.action.preview).toEqual({
      summary: 'Se borra la cuenta Ahorro',
      total: 3,
      examples: [{ label: 'Ahorro' }],
      warnings: ['No se puede deshacer.'],
    });
  });

  it('no aplica una propuesta cuya vista previa cambió y la vuelve a proponer', async () => {
    const { service, capabilities, ctx, descriptor, rows } = setup(
      'CONFIRM_REQUIRED',
      { confirmation: 'ALWAYS' },
    );
    capabilities.preview.mockResolvedValue({
      summary: 'Se borra la cuenta Ahorro',
      total: 1,
      examples: [{ label: 'Ahorro' }],
      warnings: [],
    });
    const proposal = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: ORIGIN,
    });

    capabilities.preview.mockResolvedValue({
      summary: 'Se borra la cuenta Ahorro',
      total: 4,
      examples: [{ label: 'Ahorro' }],
      warnings: [],
    });
    const confirmed = await service.confirm(ctx.userId, proposal.action.id);

    expect(confirmed.outcome).toBe('PREVIEW_CHANGED');
    expect(capabilities.execute.mock.calls).toHaveLength(0);
    expect(rows.get(proposal.action.id)?.status).toBe('PENDING');
    expect(rows.get(proposal.action.id)?.preview).toMatchObject({ total: 4 });
  });

  it('aplica la propuesta confirmada cuando la vista previa no cambió', async () => {
    const { service, capabilities, ctx, descriptor } = setup(
      'CONFIRM_REQUIRED',
      { confirmation: 'ALWAYS' },
    );
    capabilities.preview.mockResolvedValue({
      summary: 'Se borra la cuenta Ahorro',
      total: 1,
      examples: [{ label: 'Ahorro' }],
      warnings: [],
    });
    const proposal = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: ORIGIN,
    });

    const confirmed = await service.confirm(ctx.userId, proposal.action.id);

    expect(confirmed.outcome).toBe('EXECUTED');
    expect(capabilities.execute.mock.calls).toHaveLength(1);
  });

  it('cierra la propuesta como fallida si la vista previa ya no se puede calcular', async () => {
    const { service, capabilities, ctx, descriptor, rows } = setup(
      'CONFIRM_REQUIRED',
      { confirmation: 'ALWAYS' },
    );
    capabilities.preview.mockResolvedValue({
      summary: 'Se borra la cuenta Ahorro',
      total: 1,
      examples: [],
      warnings: [],
    });
    const proposal = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: ORIGIN,
    });

    capabilities.preview.mockRejectedValue(
      new AiCapabilityError('ACCOUNT_OR_CARD_NOT_FOUND', 'not found'),
    );
    const confirmed = await service.confirm(ctx.userId, proposal.action.id);

    expect(confirmed.outcome).toBe('FAILED');
    expect(rows.get(proposal.action.id)?.result).toEqual({
      ok: false,
      error: 'ACCOUNT_OR_CARD_NOT_FOUND',
    });
    expect(capabilities.execute.mock.calls).toHaveLength(0);
  });

  it('no propone una acción cuya vista previa no se puede calcular', async () => {
    const { service, capabilities, ctx, descriptor } = setup(
      'CONFIRM_REQUIRED',
      { confirmation: 'ALWAYS' },
    );
    capabilities.preview.mockRejectedValue(
      new AiCapabilityError('ACCOUNT_OR_CARD_NOT_FOUND', 'not found'),
    );

    const proposal = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: ORIGIN,
    });

    expect(proposal.outcome).toBe('FAILED');
    expect(proposal.action.result).toEqual({
      ok: false,
      error: 'ACCOUNT_OR_CARD_NOT_FOUND',
    });
  });

  it('propone un plan de varios pasos y guarda el origen correo en cada uno', async () => {
    const { service, capabilities, ctx, descriptor, rows } = setup(
      'CONFIRM_REQUIRED',
      { confirmation: 'USER_PREFERENCE', confirmBeforeActions: false },
    );
    const agenda = {
      ...descriptor,
      id: 'agenda.create_task',
      moduleSlug: 'agenda',
    };
    capabilities.discover.mockReturnValue([descriptor, agenda]);
    capabilities.planAction = jest.fn().mockResolvedValue([
      {
        capabilityId: descriptor.id,
        arguments: { budgetId: 'budget-1' },
      },
      {
        capabilityId: agenda.id,
        arguments: { title: 'Pagar la luz' },
      },
    ]);
    capabilities.resolveActionEmailOrigin = jest
      .fn()
      .mockResolvedValue('message-1');

    const results = await service.proposeAll({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: ORIGIN,
    });

    expect(results.map((result) => result.outcome)).toEqual([
      'PENDING_CONFIRMATION',
      'PENDING_CONFIRMATION',
    ]);
    expect(results[0].action.groupId).toEqual(expect.any(String));
    expect(results[1].action.groupId).toBe(results[0].action.groupId);
    expect(results.map((result) => result.action.targetModule)).toEqual([
      'finance',
      'agenda',
    ]);
    expect(results.map((result) => result.action.originType)).toEqual([
      'AGENT_EMAIL',
      'AGENT_EMAIL',
    ]);
    expect(results.map((result) => result.action.originReference)).toEqual([
      'message-1',
      'message-1',
    ]);
    expect(rows.size).toBe(2);
  });

  it('una entrada inválida para el plan cae a la propuesta fallida de siempre', async () => {
    const { service, capabilities, ctx, descriptor, rows } = setup();
    capabilities.planAction = jest
      .fn()
      .mockRejectedValue(
        new AiCapabilityError(
          'CAPABILITY_INVALID_ARGUMENTS',
          'Falta el identificador',
        ),
      );

    const proposal = await service.propose({
      ctx,
      capability: descriptor,
      rawArguments: { budgetId: 'budget-1' },
      origin: ORIGIN,
    });

    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(rows.size).toBe(1);
  });
});
