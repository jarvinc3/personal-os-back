import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NotFoundException } from '@nestjs/common';
import {
  type AiCapabilityDefinition,
  type AiCapabilityDescriptor,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { FinanceEmailProductAiCapabilities } from '@personal-os/finance';
import {
  AiActionPolicyService,
  AiActionsRepository,
  AiActionsService,
  AiCapabilityRegistry,
  AiEmailAiCapabilities,
} from '@personal-os/intelligence';

const USER_ID = 'user-1';
const MESSAGE_ID = '8e8e8e8e-8e8e-4e8e-8e8e-8e8e8e8e8e8e';
const PROPOSAL_ID = '7d7d7d7d-7d7d-4d7d-8d7d-7d7d7d7d7d7d';
const CONTEXT: AiExecutionContext = {
  userId: USER_ID,
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};
const ORIGIN = {
  type: 'AGENT_CONVERSATION',
  reference: 'conversation-1:call-1',
  conversationId: 'conversation-1',
};

const PARITY: readonly {
  capabilityId: string;
  path: string;
  method: 'get' | 'post' | 'patch';
}[] = [
  {
    capabilityId: 'ai_email_dashboard_get',
    path: '/api/intelligence',
    method: 'get',
  },
  {
    capabilityId: 'ai_email_message_list',
    path: '/api/intelligence/messages',
    method: 'get',
  },
  {
    capabilityId: 'ai_email_message_get',
    path: '/api/intelligence/messages/{messageId}',
    method: 'get',
  },
  {
    capabilityId: 'ai_email_usage_get',
    path: '/api/intelligence/email/usage',
    method: 'get',
  },
  {
    capabilityId: 'ai_email_dataset_get',
    path: '/api/intelligence/dataset',
    method: 'get',
  },
  {
    capabilityId: 'ai_email_connection_diagnostics',
    path: '/api/intelligence/email/oauth/diagnostics',
    method: 'get',
  },
  {
    capabilityId: 'ai_product_proposal_list',
    path: '/api/intelligence/email/product-proposals',
    method: 'get',
  },
  {
    capabilityId: 'ai_email_sample_import_status',
    path: '/api/intelligence/email/sample-import/{jobId}',
    method: 'get',
  },
  {
    capabilityId: 'ai_email_connect_link',
    path: '/api/intelligence/email/connect',
    method: 'post',
  },
  {
    capabilityId: 'ai_email_sync',
    path: '/api/intelligence/email/sync',
    method: 'post',
  },
  {
    capabilityId: 'ai_email_sync_bhd',
    path: '/api/intelligence/email/sync-bhd',
    method: 'post',
  },
  {
    capabilityId: 'ai_email_sample_import_start',
    path: '/api/intelligence/email/sample-import',
    method: 'post',
  },
  {
    capabilityId: 'ai_product_proposal_discover',
    path: '/api/intelligence/email/product-proposals/discover',
    method: 'post',
  },
  {
    capabilityId: 'ai_product_proposal_update',
    path: '/api/intelligence/email/product-proposals/{proposalId}',
    method: 'patch',
  },
  {
    capabilityId: 'ai_product_proposal_approve',
    path: '/api/intelligence/email/product-proposals/{proposalId}/approve',
    method: 'post',
  },
  {
    capabilityId: 'ai_product_proposal_discard',
    path: '/api/intelligence/email/product-proposals/{proposalId}/discard',
    method: 'post',
  },
];

function draft() {
  return {
    productType: 'ACCOUNT' as const,
    name: 'Cuenta BHD ****0016',
    lastFour: '0016',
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
  };
}

function proposalView(overrides: Record<string, unknown> = {}) {
  return {
    id: PROPOSAL_ID,
    productType: 'ACCOUNT' as const,
    status: 'PENDING' as const,
    matchedProductId: null,
    matchedProductIds: [],
    draft: {
      ...draft(),
      accountNumberProvided: false,
      institution: {
        ...draft().institution,
        matchedInstitutionId: 'institution-1',
        matchedInstitutionIds: ['institution-1'],
      },
    },
    approvedProductId: null,
    createdAt: '2026-12-10T10:00:00.000Z',
    evidence: [
      {
        messageId: MESSAGE_ID,
        fromDomain: 'bhd.com.do',
        subject: 'Transacciones entre mis productos',
        receivedAt: '2026-12-10T09:00:00.000Z',
        match: { label: 'Producto origen', lastFour: '0016', side: 'SOURCE' },
        createdAt: '2026-12-10T09:30:00.000Z',
      },
    ],
    ...overrides,
  };
}

type MemoryAction = {
  id: string;
  userId: string;
  actionType: string;
  targetModule: string;
  originType: string;
  originReference: string | null;
  conversationId: string | null;
  payload: JsonObject;
  preview: JsonObject | null;
  policy: string;
  policyVersion: string;
  argumentDigest: string;
  actionVersion: number;
  groupId: string | null;
  status: string;
  result: JsonObject | null;
  provider: string | null;
  model: string | null;
  createdAt: Date;
  executedAt: Date | null;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  undoneAt: Date | null;
  undoPayload: JsonObject | null;
};

function createHarness({
  confirmBeforeActions,
}: {
  confirmBeforeActions: boolean;
}) {
  const rows = new Map<string, MemoryAction>();
  let sequence = 0;
  const repository = {
    create: jest.fn((input: Record<string, unknown>) => {
      sequence += 1;
      const action: MemoryAction = {
        id: `action-${sequence}`,
        userId: input.userId as string,
        actionType: input.actionType as string,
        targetModule: input.targetModule as string,
        originType: (input.originType as string | undefined) ?? 'AGENT',
        originReference: (input.originReference as string | null) ?? null,
        conversationId: (input.conversationId as string | null) ?? null,
        payload: input.payload as JsonObject,
        preview: (input.preview as JsonObject | undefined) ?? null,
        policy: input.policy as string,
        policyVersion: input.policyVersion as string,
        argumentDigest: input.argumentDigest as string,
        actionVersion: (input.actionVersion as number | undefined) ?? 1,
        groupId: (input.groupId as string | undefined) ?? null,
        status: (input.status as string | undefined) ?? 'PENDING',
        result: (input.result as JsonObject | undefined) ?? null,
        provider: (input.provider as string | undefined) ?? null,
        model: (input.model as string | undefined) ?? null,
        createdAt: new Date('2026-12-10T10:00:00.000Z'),
        executedAt: null,
        confirmedAt: null,
        cancelledAt: null,
        undoneAt: null,
        undoPayload: null,
      };
      rows.set(action.id, action);
      return Promise.resolve(action);
    }),
    findById: jest.fn((id: string, userId: string) => {
      const action = rows.get(id);
      return Promise.resolve(
        action && action.userId === userId ? action : null,
      );
    }),
    findClaimedForExecution: jest.fn(
      (input: {
        id: string;
        userId: string;
        actionType: string;
        policy: string;
        policyVersion: string;
        argumentDigest: string;
      }) => {
        const action = rows.get(input.id);
        const matches =
          action !== undefined &&
          action.userId === input.userId &&
          action.actionType === input.actionType &&
          action.policy === input.policy &&
          action.policyVersion === input.policyVersion &&
          action.argumentDigest === input.argumentDigest &&
          action.status === 'RUNNING';
        return Promise.resolve(matches ? action : null);
      },
    ),
    claimForExecution: jest.fn((id: string, userId: string) => {
      const action = rows.get(id);
      if (!action || action.userId !== userId || action.status !== 'PENDING') {
        return Promise.resolve(null);
      }
      action.status = 'RUNNING';
      action.executedAt = new Date('2026-12-10T10:01:00.000Z');
      action.confirmedAt = action.executedAt;
      return Promise.resolve(action);
    }),
    claimForCancel: jest.fn(),
    updateStatus: jest.fn(
      (id: string, userId: string, status: string, result?: JsonObject) => {
        const action = rows.get(id);
        if (
          !action ||
          action.userId !== userId ||
          action.status !== 'RUNNING'
        ) {
          return Promise.resolve({ count: 0 });
        }
        action.status = status;
        action.result = result ?? null;
        return Promise.resolve({ count: 1 });
      },
    ),
    replacePreview: jest.fn(),
    failPending: jest.fn(),
    cancelPendingInGroup: jest.fn(
      ({
        groupId,
        userId,
        exceptActionId,
      }: {
        groupId: string;
        userId: string;
        exceptActionId: string;
      }) => {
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
        return Promise.resolve(cancelled);
      },
    ),
    listForUser: jest.fn((userId: string) =>
      Promise.resolve(
        [...rows.values()].filter((action) => action.userId === userId),
      ),
    ),
    markUndone: jest.fn(),
    listByConversation: jest.fn().mockResolvedValue([]),
  };
  const email = {
    dashboard: jest.fn().mockResolvedValue({
      connection: { connected: true },
      counters: { importedMessages: 1 },
    }),
    listMessages: jest.fn().mockResolvedValue({
      items: [],
      hasMore: false,
      nextCursor: null,
    }),
    getMessage: jest.fn(),
    createAuthorizationUrl: jest.fn().mockReturnValue('https://example.test'),
    oauthDiagnostics: jest.fn().mockReturnValue({
      configured: true,
      provider: 'GMAIL',
      scopes: [],
      status: 'ready',
    }),
  };
  const sync = {
    getSyncSnapshotForUser: jest.fn().mockResolvedValue({
      syncProgress: null,
      syncInProgress: false,
    }),
    syncForUser: jest.fn().mockResolvedValue({
      connected: true,
      syncStarted: true,
    }),
    syncScopedBhdForUser: jest.fn().mockResolvedValue({
      connected: true,
      query: 'from:bhd.com.do',
      found: 0,
      imported: 0,
      skipped: 0,
      nextPageToken: null,
      estimatedTotal: 0,
    }),
  };
  const usage = { getUsage: jest.fn().mockResolvedValue({ totals: {} }) };
  const evidence = {
    datasetSummary: jest.fn().mockResolvedValue({
      id: 'dataset-1',
      name: 'EMAIL_V1',
      partitions: { TRAIN: 0, VALIDATION: 0, HOLDOUT: 0 },
    }),
  };
  const view = proposalView();
  const proposals = {
    list: jest.fn().mockResolvedValue([view]),
    get: jest.fn().mockResolvedValue(view),
    update: jest.fn().mockResolvedValue(view),
    approve: jest.fn().mockResolvedValue({
      ...view,
      status: 'APPROVED',
      approvedProductId: 'account-1',
      approval: {
        duplicate: false,
        productId: 'account-1',
        reevaluatedSignals: 1,
      },
    }),
    discard: jest.fn().mockResolvedValue(proposalView({ status: 'DISCARDED' })),
    discover: jest.fn().mockResolvedValue({
      scanned: 0,
      limit: 200,
      limitReached: false,
      created: 0,
      evidenceAdded: 0,
      ignored: 0,
      alreadyExists: 0,
      ambiguous: 0,
      proposals: [],
    }),
    firstEvidenceMessageId: jest.fn().mockResolvedValue(MESSAGE_ID),
  };
  const sampleImport = {
    start: jest.fn().mockResolvedValue({ id: 'job-1', status: 'QUEUED' }),
    getForUser: jest.fn(),
  };
  const prisma = {
    userModule: {
      findFirst: jest.fn().mockResolvedValue({ id: 'um-ai' }),
    },
    user: {
      findUnique: jest.fn().mockResolvedValue({
        fullName: 'Titular de Prueba',
        email: 'titular@example.com',
      }),
    },
  };
  const catalog = {
    createOrReuse: jest
      .fn()
      .mockResolvedValue({ productId: 'account-1', duplicate: false }),
  };
  const draftSource = { readDraft: jest.fn().mockResolvedValue(draft()) };
  const providers = [
    new AiEmailAiCapabilities(
      email as never,
      sync as never,
      usage as never,
      evidence as never,
      proposals as never,
      sampleImport as never,
      prisma as never,
      {
        get: jest.fn((key: string) => {
          if (key === 'AI_EMAIL_BANK_SENDER_DOMAINS') {
            return ['bhd.com.do'];
          }
          return key === 'NODE_ENV' ? 'development' : undefined;
        }),
      } as never,
    ),
    new FinanceEmailProductAiCapabilities(catalog as never, draftSource),
  ];
  const registry = new AiCapabilityRegistry(
    repository as unknown as AiActionsRepository,
  );
  for (const provider of providers) {
    registry.register(provider);
  }
  const actions = new AiActionsService(
    repository as unknown as AiActionsRepository,
    new AiActionPolicyService(),
    registry,
    { get: jest.fn().mockReturnValue(3) } as never,
    {
      forActions: jest.fn().mockResolvedValue(new Map()),
    } as never,
    {
      findById: jest.fn().mockResolvedValue({
        preferences: { ai: { confirmBeforeActions } },
        locale: 'es-DO',
        timezone: 'UTC',
      }),
    } as never,
  );
  const descriptorOf = (capabilityId: string): AiCapabilityDescriptor => {
    const descriptor = registry
      .discover('ai')
      .concat(registry.discover('finance'))
      .find((candidate) => candidate.id === capabilityId);
    if (!descriptor) {
      throw new Error(`No se publica ${capabilityId}`);
    }
    return descriptor;
  };
  const definitionOf = (capabilityId: string): AiCapabilityDefinition => {
    const definition = providers
      .flatMap((provider) => provider.describe())
      .find((candidate) => candidate.id === capabilityId);
    if (!definition) {
      throw new Error(`No se declara ${capabilityId}`);
    }
    return definition;
  };
  return {
    registry,
    actions,
    rows,
    email,
    sync,
    proposals,
    sampleImport,
    catalog,
    draftSource,
    descriptorOf,
    definitionOf,
  };
}

function warningsOf(action: MemoryAction): string {
  const warnings = action.preview?.warnings;
  if (!Array.isArray(warnings)) {
    return '';
  }
  return warnings
    .filter((warning): warning is string => typeof warning === 'string')
    .join(' ');
}

describe('Paridad del agente para correo y propuestas de producto (#717)', () => {
  it('cada una de las 16 herramientas apunta a su ruta REST publicada', () => {
    const spec = JSON.parse(
      readFileSync(join(process.cwd(), 'swagger-spec.json'), 'utf8'),
    ) as { paths: Record<string, Record<string, unknown>> };
    const harness = createHarness({ confirmBeforeActions: true });

    for (const parity of PARITY) {
      const descriptor = harness.descriptorOf(parity.capabilityId);
      expect({
        capabilityId: parity.capabilityId,
        moduleSlug: descriptor.moduleSlug,
        hasPath: Boolean(spec.paths[parity.path]?.[parity.method]),
      }).toEqual({
        capabilityId: parity.capabilityId,
        moduleSlug: 'ai',
        hasPath: true,
      });
    }
  });

  it('deja fuera las exclusiones intencionales del agente', () => {
    const harness = createHarness({ confirmBeforeActions: true });
    const ids = harness.registry.discover().map((descriptor) => descriptor.id);

    expect(
      ids.filter((id) =>
        /(reset|wipe|branches|consent|receivable_share)/.test(id),
      ),
    ).toEqual([]);
    expect(ids).toContain('ai_email_connect_link');
  });

  it('las escrituras reversibles siguen la preferencia y las delicadas siempre confirman', async () => {
    const harness = createHarness({ confirmBeforeActions: false });

    for (const capabilityId of [
      'ai_email_sync',
      'ai_product_proposal_discover',
    ]) {
      const proposal = await harness.actions.propose({
        ctx: CONTEXT,
        capability: harness.descriptorOf(capabilityId),
        rawArguments:
          capabilityId === 'ai_product_proposal_discover' ? { limit: 10 } : {},
        origin: ORIGIN,
      });
      expect({
        capabilityId,
        outcome: proposal.outcome,
        status: proposal.action.status,
      }).toEqual({
        capabilityId,
        outcome: 'EXECUTED',
        status: 'SUCCESS',
      });
    }
    expect(harness.sync.syncForUser).toHaveBeenCalledWith(USER_ID);
    expect(harness.proposals.discover).toHaveBeenCalledWith({
      userId: USER_ID,
      messageIds: undefined,
      limit: 10,
    });

    for (const capabilityId of [
      'ai_product_proposal_update',
      'ai_product_proposal_discard',
      'ai_product_proposal_approve',
    ]) {
      const proposal = await harness.actions.propose({
        ctx: CONTEXT,
        capability: harness.descriptorOf(capabilityId),
        rawArguments: { proposalId: PROPOSAL_ID },
        origin: ORIGIN,
      });
      expect({
        capabilityId,
        outcome: proposal.outcome,
        status: proposal.action.status,
      }).toMatchObject({
        capabilityId,
        outcome: 'PENDING_CONFIRMATION',
        status: 'PENDING',
      });
    }
  });

  it('aprobar sin producto registra dos pasos con el mismo grupo y origen correo', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const approvalProposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability: harness.descriptorOf('ai_product_proposal_approve'),
      rawArguments: { proposalId: PROPOSAL_ID },
      origin: ORIGIN,
    });

    expect(approvalProposal.outcome).toBe('PENDING_CONFIRMATION');
    const created = [...harness.rows.values()];
    expect(created).toHaveLength(2);
    expect(created.map((action) => action.targetModule)).toEqual([
      'ai',
      'finance',
    ]);
    expect(created.map((action) => action.actionType)).toEqual([
      'ai_product_proposal_approve',
      'finance_email_product_create',
    ]);
    expect(created[0].groupId).toEqual(expect.any(String));
    expect(created[1].groupId).toBe(created[0].groupId);
    expect(created.every((action) => action.originType === 'AGENT_EMAIL')).toBe(
      true,
    );
    expect(
      created.every((action) => action.originReference === MESSAGE_ID),
    ).toBe(true);
    expect(created.every((action) => action.status === 'PENDING')).toBe(true);
    expect(warningsOf(created[0])).toContain('no se puede deshacer');
    expect(warningsOf(created[1])).toContain('no se puede deshacer');
    expect(harness.proposals.approve).not.toHaveBeenCalled();
    expect(harness.catalog.createOrReuse).not.toHaveBeenCalled();

    const history = await harness.actions.listForUser(USER_ID, {
      limit: 20,
      after: null,
    });
    expect(history).toHaveLength(2);
    expect(history.map((action) => action.groupId)).toEqual([
      created[0].groupId,
      created[1].groupId,
    ]);

    const firstConfirmed = await harness.actions.confirm(
      USER_ID,
      created[0].id,
    );
    expect(firstConfirmed.outcome).toBe('EXECUTED');
    expect(harness.proposals.approve).toHaveBeenCalledWith({
      userId: USER_ID,
      proposalId: PROPOSAL_ID,
      productId: undefined,
    });

    const secondConfirmed = await harness.actions.confirm(
      USER_ID,
      created[1].id,
    );
    expect(secondConfirmed.outcome).toBe('EXECUTED');
    expect(harness.catalog.createOrReuse).toHaveBeenCalledWith(
      USER_ID,
      draft(),
    );
  });

  it('un id ajeno de propuesta responde como no encontrado y no aplica nada', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    harness.proposals.get.mockRejectedValue(
      new NotFoundException('Propuesta no encontrada'),
    );

    const discardProposal = await harness.actions.propose({
      ctx: CONTEXT,
      capability: harness.descriptorOf('ai_product_proposal_discard'),
      rawArguments: { proposalId: PROPOSAL_ID },
      origin: ORIGIN,
    });

    expect(discardProposal.outcome).toBe('FAILED');
    expect(discardProposal.action.result).toEqual({
      ok: false,
      error: 'EMAIL_PRODUCT_PROPOSAL_NOT_FOUND',
    });
    expect(harness.proposals.discard).not.toHaveBeenCalled();
  });

  it('la vista previa de una propuesta rechaza argumentos inválidos como la ruta', () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const definition = harness.definitionOf('ai_product_proposal_update');

    expect(() =>
      definition.validateInput({
        proposalId: PROPOSAL_ID,
        lastFour: '12',
      }),
    ).toThrow();
    expect(() =>
      harness.registry.validateInput('ai_product_proposal_update', {
        proposalId: PROPOSAL_ID,
        accountType: 'OTRA',
      }),
    ).toThrow(/CAPABILITY_INVALID_ARGUMENTS|Invalid/);
  });
});
