import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NotFoundException } from '@nestjs/common';
import type { AiAction as StoredAiAction } from '@personal-os/database';
import type {
  AiActionPolicy,
  AiCapabilityDefinition,
  AiCapabilityDescriptor,
  AiExecutionContext,
  JsonObject,
} from '@personal-os/contracts';
import { AI_ACTION_POLICY_VERSION } from '@personal-os/contracts';
import {
  AiActionPolicyService,
  AiActionsRepository,
  AiActionsService,
  AiCapabilityRegistry,
  AiEvidenceAiCapabilities,
  AiKnowledgeAiCapabilities,
  AiMemoriesAiCapabilities,
  AiSignalsAiCapabilities,
  aiActionArgumentDigest,
} from '@personal-os/intelligence';

const USER_ID = 'user-1';
const CONTEXT: AiExecutionContext = {
  userId: USER_ID,
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

type ParityCase = {
  capabilityId: string;
  method: 'get' | 'post' | 'patch' | 'delete';
  path: string;
  valid: JsonObject;
  invalid: JsonObject;
};

/**
 * Las diecisiete herramientas de la tanda 7: cada una con su ruta REST real y
 * una entrada válida e inválida para comparar agente y confirmación.
 */
const PARITY: readonly ParityCase[] = [
  {
    capabilityId: 'ai_review_queue_list',
    method: 'get',
    path: '/api/intelligence/review-queue',
    valid: { semanticType: 'FIN_TRANSACTION', status: ['PENDING'] },
    invalid: { confidenceMin: 2 },
  },
  {
    capabilityId: 'ai_review_group_list',
    method: 'get',
    path: '/api/intelligence/review-groups',
    valid: { order: 'IMPACT', page: 1, pageSize: 20 },
    invalid: { pageSize: 101 },
  },
  {
    capabilityId: 'ai_run_list',
    method: 'get',
    path: '/api/intelligence/runs',
    valid: {},
    invalid: { unexpected: true },
  },
  {
    capabilityId: 'ai_knowledge_list',
    method: 'get',
    path: '/api/intelligence/knowledge',
    valid: {},
    invalid: { scope: 'GLOBAL' },
  },
  {
    capabilityId: 'ai_knowledge_export',
    method: 'get',
    path: '/api/intelligence/knowledge/me/export',
    valid: {},
    invalid: { include: 'messages' },
  },
  {
    capabilityId: 'ai_memory_list',
    method: 'get',
    path: '/api/intelligence/memories',
    valid: { status: 'PENDING' },
    invalid: { status: 'OTRO' },
  },
  {
    capabilityId: 'ai_signal_list',
    method: 'get',
    path: '/api/intelligence/signals',
    valid: {},
    invalid: { limit: 100 },
  },
  {
    capabilityId: 'ai_signal_get',
    method: 'get',
    path: '/api/intelligence/signals/{signalId}',
    valid: { signalId: 'signal-1' },
    invalid: { signalId: '' },
  },
  {
    capabilityId: 'ai_review_group_verify',
    method: 'post',
    path: '/api/intelligence/review-groups/verifications',
    valid: { fromAddress: 'avisos@banco.com', verdict: 'CONFIRMED' },
    invalid: { fromAddress: 'avisos@banco.com', verdict: 'REJECTED' },
  },
  {
    capabilityId: 'ai_message_verify_batch',
    method: 'post',
    path: '/api/intelligence/messages/verifications/batch',
    valid: { messageIds: ['m-1', 'm-2'], verdict: 'CONFIRMED' },
    invalid: { messageIds: ['m-1', 'm-1'], verdict: 'CONFIRMED' },
  },
  {
    capabilityId: 'ai_message_verify',
    method: 'post',
    path: '/api/intelligence/messages/{messageId}/verifications',
    valid: { messageId: 'm-1', verdict: 'CONFIRMED' },
    invalid: { messageId: 'm-1', verdict: 'OTRO' },
  },
  {
    capabilityId: 'ai_run_evaluate',
    method: 'post',
    path: '/api/intelligence/runs/evaluate',
    valid: {},
    invalid: { runId: 'otra' },
  },
  {
    capabilityId: 'ai_run_compare',
    method: 'post',
    path: '/api/intelligence/runs/compare',
    valid: { firstRunId: 'run-1', secondRunId: 'run-2' },
    invalid: { firstRunId: 'run-1' },
  },
  {
    capabilityId: 'ai_memory_update',
    method: 'patch',
    path: '/api/intelligence/memories/{memoryId}',
    valid: { memoryId: 'mem-1', content: 'El café va en Ocio' },
    invalid: { memoryId: 'mem-1', content: 'x'.repeat(281) },
  },
  {
    capabilityId: 'ai_memory_confirm',
    method: 'post',
    path: '/api/intelligence/memories/{memoryId}/confirm',
    valid: { memoryId: 'mem-1' },
    invalid: { memoryId: '' },
  },
  {
    capabilityId: 'ai_memory_discard',
    method: 'post',
    path: '/api/intelligence/memories/{memoryId}/discard',
    valid: { memoryId: 'mem-1' },
    invalid: { memoryId: '' },
  },
  {
    capabilityId: 'ai_memory_delete',
    method: 'delete',
    path: '/api/intelligence/memories/{memoryId}',
    valid: { memoryId: 'mem-1' },
    invalid: { memoryId: '' },
  },
];

const READ_IDS = [
  'ai_review_queue_list',
  'ai_review_group_list',
  'ai_run_list',
  'ai_knowledge_list',
  'ai_knowledge_export',
  'ai_memory_list',
  'ai_signal_list',
  'ai_signal_get',
];

const IRREVERSIBLE_IDS = [
  'ai_review_group_verify',
  'ai_message_verify_batch',
  'ai_message_verify',
  'ai_memory_discard',
  'ai_memory_delete',
];

const REVERSIBLE_IDS = [
  'ai_memory_update',
  'ai_memory_confirm',
  'ai_run_evaluate',
  'ai_run_compare',
];

const WRITE_IDS = [...IRREVERSIBLE_IDS, ...REVERSIBLE_IDS];

function memoryRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'mem-1',
    userId: USER_ID,
    moduleSlug: 'finance',
    content: 'El café va en Comida',
    confirmed: false,
    lastUsedAt: null,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  };
}

function memoryView(row: ReturnType<typeof memoryRow>) {
  return {
    id: row.id,
    moduleSlug: row.moduleSlug,
    content: row.content,
    confirmed: row.confirmed,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    unused: false,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function runRow(id: string) {
  return {
    id,
    datasetId: 'dataset-1',
    mode: 'EVALUATE',
    status: 'COMPLETED',
    observationSequence: '10',
    verificationSequence: '12',
    consentRevision: '3',
    reproductionStatus: 'COMPLETE',
    missingEvidence: {},
    projectorVersion: 'projector-v1',
    policyVersion: 'policy-v1',
    pipelineVersion: 'pipeline-v1',
    detectorVersion: 'detector-v1',
    promptVersion: 'prompt-v1',
    schemaVersion: 'schema-v1',
    configuration: { evaluationSet: 'HOLDOUT' },
    metrics: { precision: 0.9 },
    startedAt: new Date('2026-12-10T10:00:00.000Z'),
    completedAt: new Date('2026-12-10T10:02:00.000Z'),
    error: null,
  };
}

function signalRow() {
  return {
    id: 'signal-1',
    userId: USER_ID,
    type: 'FINANCE.TRANSACTION_DETECTED',
    domain: 'FINANCE',
    sourceType: 'EMAIL_MESSAGE',
    sourceId: 'm-1',
    payload: { relevance: true, transaction: { kind: 'TRANSACTION' } },
    status: 'ROUTED',
    priority: 62,
    confidence: 0.62,
    occurredAt: new Date('2026-12-09T14:30:00.000Z'),
    detectedAt: new Date('2026-12-09T14:31:00.000Z'),
    deduplicationKey: 'EMAIL_MESSAGE:m-1',
    correlationKey: `${USER_ID}:email:m-1`,
    createdAt: new Date('2026-12-09T14:31:00.000Z'),
    updatedAt: new Date('2026-12-09T14:31:00.000Z'),
    evidence: [
      {
        id: 'evidence-1',
        userId: USER_ID,
        signalId: 'signal-1',
        sourceType: 'EMAIL_CLASSIFICATION',
        sourceId: 'm-1',
        excerpt: { classificationPath: 'MODEL' },
        createdAt: new Date('2026-12-09T14:31:00.000Z'),
      },
    ],
  };
}

function createServices() {
  let memory = memoryRow();
  const evidence = {
    reviewQueue: jest.fn().mockResolvedValue({
      items: [],
      counts: { all: 0, TRAIN: 0, VALIDATION: 0, HOLDOUT: 0 },
      hasMore: false,
      nextCursor: null,
    }),
    listReviewGroups: jest.fn().mockResolvedValue({
      items: [],
      page: 1,
      pageSize: 20,
      totalGroups: 0,
      hasMore: false,
    }),
    previewReviewGroupVerification: jest.fn().mockResolvedValue({
      fromAddress: 'avisos@banco.com',
      templateFingerprint: null,
      pending: 1,
      holdoutExcluded: 0,
      alreadyVerified: 0,
      samples: [
        { id: 'm-1', subject: 'Consumo', fromAddress: 'avisos@banco.com' },
      ],
    }),
    verifyReviewGroup: jest.fn().mockResolvedValue({
      verified: 1,
      holdoutExcluded: 0,
      alreadyVerified: 0,
      requeued: 0,
    }),
    previewReviewSelectionVerification: jest.fn().mockResolvedValue({
      total: 1,
      samples: [
        { id: 'm-1', subject: 'Consumo', fromAddress: 'avisos@banco.com' },
      ],
    }),
    verifyReviewSelection: jest.fn().mockResolvedValue({
      verified: 1,
      alreadyVerified: 0,
      requeued: 0,
    }),
    previewMessageVerification: jest.fn().mockResolvedValue({
      id: 'm-1',
      subject: 'Consumo',
      fromAddress: 'avisos@banco.com',
    }),
    verifyMessage: jest.fn().mockResolvedValue({
      sequence: '8',
      verifierRole: 'USER',
      targetType: 'EMAIL_MESSAGE',
      targetId: 'm-1',
      verdict: 'CONFIRMED',
      correctedPayload: null,
      notes: null,
      isGroundTruth: false,
      requeued: 0,
      createdAt: new Date('2026-12-10T11:00:00.000Z'),
    }),
    listRuns: jest.fn().mockResolvedValue([runRow('run-1'), runRow('run-2')]),
    evaluateHoldout: jest.fn().mockResolvedValue(runRow('run-3')),
    compareRuns: jest.fn().mockResolvedValue({
      comparable: true,
      warning: null,
      first: runRow('run-1'),
      second: runRow('run-2'),
      deltas: { precision: 0.02 },
    }),
  };
  const knowledge = {
    listForUser: jest.fn().mockResolvedValue({ personal: [], global: [] }),
  };
  const deletion = {
    deleteMyData: jest.fn().mockResolvedValue({
      deleted: true,
      deletedMessages: 0,
      detachedVerifications: 0,
      detachedObservations: 0,
      deletedConversations: 0,
      deletedActions: 0,
      deletedViewSuggestions: 0,
      deletedSampleImports: 0,
    }),
    streamExportForUser: jest.fn(
      async (userId: string, write: (chunk: string) => Promise<void>) => {
        await write(`{"exportedAt":"2026-12-10T00:00:00.000Z"}`);
        void userId;
      },
    ),
  };
  const memories = {
    list: jest.fn(() => Promise.resolve([memoryView(memory)])),
    findView: jest.fn((userId: string, memoryId: string) =>
      Promise.resolve(
        userId === USER_ID && memoryId === memory.id
          ? memoryView(memory)
          : null,
      ),
    ),
    update: jest.fn((userId: string, memoryId: string, content: string) => {
      void userId;
      void memoryId;
      memory = { ...memory, content, confirmed: true };
      return Promise.resolve(memoryView(memory));
    }),
    confirm: jest.fn((userId: string, memoryId: string) => {
      void userId;
      void memoryId;
      memory = { ...memory, confirmed: true };
      return Promise.resolve(memoryView(memory));
    }),
    discard: jest.fn(() => Promise.resolve(undefined)),
    remove: jest.fn(() => Promise.resolve(undefined)),
    restore: jest.fn(
      ({ content, confirmed }: { content: string; confirmed: boolean }) => {
        memory = { ...memory, content, confirmed };
        return Promise.resolve(memoryView(memory));
      },
    ),
  };
  const signals = {
    listForUser: jest.fn().mockResolvedValue({ data: [signalRow()] }),
    getForUser: jest.fn((userId: string, signalId: string) => {
      if (userId !== USER_ID || signalId !== 'signal-1') {
        return Promise.reject(new NotFoundException('Señal no encontrada'));
      }
      return Promise.resolve(signalRow());
    }),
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
    aiKnowledge: { count: jest.fn().mockResolvedValue(0) },
    aiMemory: { count: jest.fn().mockResolvedValue(0) },
    aiEmailMessage: { count: jest.fn().mockResolvedValue(0) },
    aiConversation: { count: jest.fn().mockResolvedValue(0) },
    aiAction: { count: jest.fn().mockResolvedValue(0) },
  };
  return {
    evidence,
    knowledge,
    deletion,
    memories,
    signals,
    prisma,
    setMemory(next: typeof memory) {
      memory = next;
    },
    getMemory() {
      return memory;
    },
  };
}

type FakeRepository = {
  repository: AiActionsRepository;
  rows: Map<string, StoredAiAction>;
};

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
        preview: (input.preview as Record<string, unknown> | undefined) ?? null,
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
      const action = rows.get(id);
      if (!action || action.userId !== userId || action.status !== 'PENDING') {
        return Promise.resolve(null);
      }
      const moved = {
        ...action,
        status: 'RUNNING',
        executedAt: new Date(),
      } as unknown as StoredAiAction;
      rows.set(id, moved);
      return Promise.resolve(moved);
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
    replacePreview(input: {
      id: string;
      userId: string;
      preview: Record<string, unknown>;
    }) {
      const action = rows.get(input.id);
      if (
        !action ||
        action.userId !== input.userId ||
        action.status !== 'PENDING'
      ) {
        return Promise.resolve(null);
      }
      const updated = { ...action, preview: input.preview };
      rows.set(input.id, updated as unknown as StoredAiAction);
      return Promise.resolve(updated as unknown as StoredAiAction);
    },
    failPending(input: { id: string; userId: string; error: string }) {
      const action = rows.get(input.id);
      if (
        !action ||
        action.userId !== input.userId ||
        action.status !== 'PENDING'
      ) {
        return Promise.resolve(null);
      }
      const failed = {
        ...action,
        status: 'FAILED',
        result: { ok: false, error: input.error },
      } as unknown as StoredAiAction;
      rows.set(input.id, failed);
      return Promise.resolve(failed);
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
  return { repository: repository as unknown as AiActionsRepository, rows };
}

function bankDomainConfig() {
  return {
    get: jest.fn((key: string) =>
      key === 'AI_EMAIL_BANK_SENDER_DOMAINS' ? ['banco.com'] : undefined,
    ),
  };
}

function createHarness({
  confirmBeforeActions = true,
  moduleEnabled = true,
}: {
  confirmBeforeActions?: boolean;
  moduleEnabled?: boolean;
} = {}) {
  const services = createServices();
  services.prisma.userModule.findFirst.mockResolvedValue(
    moduleEnabled ? { id: 'um-ai' } : null,
  );
  const { repository, rows } = createFakeActionsRepository();
  const registry = new AiCapabilityRegistry(repository);
  registry.register(
    new AiEvidenceAiCapabilities(
      services.evidence as never,
      services.prisma as never,
      bankDomainConfig() as never,
    ),
  );
  registry.register(
    new AiKnowledgeAiCapabilities(
      services.prisma as never,
      services.deletion as never,
      services.knowledge as never,
    ),
  );
  registry.register(
    new AiMemoriesAiCapabilities(
      services.memories as never,
      services.prisma as never,
    ),
  );
  registry.register(
    new AiSignalsAiCapabilities(
      services.signals as never,
      services.prisma as never,
    ),
  );
  const users = {
    findById: jest.fn().mockResolvedValue({
      preferences: { ai: { confirmBeforeActions } },
      locale: 'es-DO',
      timezone: 'UTC',
    }),
  };
  return {
    registry,
    rows,
    services,
    policy: new AiActionPolicyService(),
    actions: new AiActionsService(
      repository,
      new AiActionPolicyService(),
      registry,
      { get: () => 3 } as never,
      { forActions: jest.fn().mockResolvedValue(new Map()) } as never,
      users as never,
    ),
    descriptor: (capabilityId: string): AiCapabilityDescriptor => {
      const descriptor = registry
        .discover('ai')
        .find((candidate) => candidate.id === capabilityId);
      if (!descriptor) {
        throw new Error(`El módulo de IA no publica ${capabilityId}`);
      }
      return descriptor;
    },
    definition: (capabilityId: string): AiCapabilityDefinition => {
      const provider = [
        new AiEvidenceAiCapabilities(
          services.evidence as never,
          services.prisma as never,
          bankDomainConfig() as never,
        ),
        new AiKnowledgeAiCapabilities(
          services.prisma as never,
          services.deletion as never,
          services.knowledge as never,
        ),
        new AiMemoriesAiCapabilities(
          services.memories as never,
          services.prisma as never,
        ),
        new AiSignalsAiCapabilities(
          services.signals as never,
          services.prisma as never,
        ),
      ]
        .flatMap((candidate) => candidate.describe())
        .find((candidate) => candidate.id === capabilityId);
      if (!provider) {
        throw new Error(`El módulo de IA no declara ${capabilityId}`);
      }
      return provider;
    },
  };
}

type Harness = ReturnType<typeof createHarness>;

function propose({
  harness,
  capabilityId,
  rawArguments,
  originType = 'AGENT_CONVERSATION',
}: {
  harness: Harness;
  capabilityId: string;
  rawArguments: JsonObject;
  originType?: string;
}) {
  return harness.actions.propose({
    ctx: CONTEXT,
    capability: harness.descriptor(capabilityId),
    rawArguments,
    origin: {
      type: originType,
      reference: 'conversation-1:invocation-1:call-1',
      conversationId: 'conversation-1',
    },
  });
}

function storePendingAction(
  harness: Harness,
  pending: { capabilityId: string; payload: JsonObject },
): StoredAiAction {
  const action = {
    id: `stored-${pending.capabilityId}`,
    originType: 'AGENT_CONVERSATION',
    originReference: 'conversation-1',
    conversationId: 'conversation-1',
    userId: USER_ID,
    actionType: pending.capabilityId,
    targetModule: 'ai',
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

function invalidArgumentsCode(
  harness: Harness,
  capabilityId: string,
  invalid: JsonObject,
): string {
  try {
    harness.registry.validateInput(capabilityId, invalid);
    return 'ACCEPTED';
  } catch (error) {
    return (error as { code?: string }).code ?? 'UNKNOWN';
  }
}

describe('paridad de las capacidades de Inteligencia entre el agente y la API', () => {
  it('publica cada herramienta con su ruta REST existente', () => {
    const spec = JSON.parse(
      readFileSync(join(process.cwd(), 'swagger-spec.json'), 'utf8'),
    ) as { paths: Record<string, Record<string, unknown>> };

    for (const parity of PARITY) {
      expect({
        capabilityId: parity.capabilityId,
        path: parity.path,
        hasMethod: Boolean(spec.paths[parity.path]?.[parity.method]),
      }).toEqual({
        capabilityId: parity.capabilityId,
        path: parity.path,
        hasMethod: true,
      });
    }
  });

  it('declara módulo ai, efecto y nivel de confirmación en cada capacidad', () => {
    const harness = createHarness();

    for (const parity of PARITY) {
      const descriptor = harness.descriptor(parity.capabilityId);
      expect({
        capabilityId: parity.capabilityId,
        moduleSlug: descriptor.moduleSlug,
        title: Boolean(descriptor.title?.trim()),
      }).toEqual({
        capabilityId: parity.capabilityId,
        moduleSlug: 'ai',
        title: true,
      });
      if (READ_IDS.includes(parity.capabilityId)) {
        expect({
          capabilityId: parity.capabilityId,
          effect: descriptor.effect,
          policy: descriptor.actionPolicy,
          confirmation: descriptor.confirmation,
        }).toEqual({
          capabilityId: parity.capabilityId,
          effect: 'READ',
          policy: undefined,
          confirmation: undefined,
        });
        continue;
      }
      expect(descriptor.effect).toBe('WRITE');
      if (IRREVERSIBLE_IDS.includes(parity.capabilityId)) {
        expect({
          capabilityId: parity.capabilityId,
          reversibility: descriptor.reversibility,
          confirmation: descriptor.confirmation,
          undoable: descriptor.undoable,
        }).toEqual({
          capabilityId: parity.capabilityId,
          reversibility: 'IRREVERSIBLE',
          confirmation: 'ALWAYS',
          undoable: false,
        });
        continue;
      }
      expect(descriptor).toMatchObject({
        reversibility: 'REVERSIBLE',
        confirmation: 'USER_PREFERENCE',
      });
      expect(descriptor.undoable).toBe(
        parity.capabilityId === 'ai_memory_update' ||
          parity.capabilityId === 'ai_memory_confirm',
      );
    }
  });

  it('las lecturas no crean acciones ni piden confirmación', async () => {
    const harness = createHarness({ confirmBeforeActions: false });

    for (const parity of PARITY.filter((entry) =>
      READ_IDS.includes(entry.capabilityId),
    )) {
      const output = await harness.registry.execute(
        CONTEXT,
        parity.capabilityId,
        parity.valid,
      );
      expect({
        capabilityId: parity.capabilityId,
        isObject: Boolean(output),
      }).toEqual({ capabilityId: parity.capabilityId, isObject: true });
    }
    expect(harness.rows.size).toBe(0);
  });

  it('las lecturas devuelven los campos mínimos y solo datos propios', async () => {
    const harness = createHarness();

    const signals = await harness.registry.execute(
      CONTEXT,
      'ai_signal_list',
      {},
    );
    expect(JSON.stringify(signals)).not.toContain('correlationKey');
    expect(JSON.stringify(signals)).not.toContain('classificationPath');

    const detail = await harness.registry.execute(CONTEXT, 'ai_signal_get', {
      signalId: 'signal-1',
    });
    expect(JSON.stringify(detail)).not.toContain('classificationPath');
  });

  it('un id ajeno o inexistente responde como no encontrado', async () => {
    const harness = createHarness();
    harness.services.evidence.previewReviewGroupVerification.mockRejectedValue(
      new NotFoundException('Grupo de revisión no encontrado'),
    );
    harness.services.evidence.previewMessageVerification.mockRejectedValue(
      new NotFoundException('Mensaje no encontrado'),
    );
    harness.services.evidence.compareRuns.mockRejectedValue(
      new NotFoundException('Run no encontrado'),
    );
    const expected: Record<string, string> = {
      ai_review_group_verify: 'REVIEW_GROUP_NOT_FOUND',
      ai_message_verify: 'EMAIL_MESSAGE_NOT_FOUND',
      ai_run_compare: 'ANALYSIS_RUN_NOT_FOUND',
    };

    for (const [capabilityId, code] of Object.entries(expected)) {
      const parity = PARITY.find(
        (entry) => entry.capabilityId === capabilityId,
      )!;
      const proposal = await propose({
        harness,
        capabilityId,
        rawArguments: parity.valid,
      });
      expect({
        capabilityId,
        outcome: proposal.outcome,
        result: proposal.action.result,
      }).toEqual({
        capabilityId,
        outcome: 'FAILED',
        result: { ok: false, error: code },
      });
    }

    await expect(
      harness.registry.execute(CONTEXT, 'ai_signal_get', {
        signalId: 'ajena',
      }),
    ).rejects.toMatchObject({ code: 'SIGNAL_NOT_FOUND' });

    const memory = await propose({
      harness,
      capabilityId: 'ai_memory_confirm',
      rawArguments: { memoryId: 'mem-ajena' },
    });
    expect(memory).toMatchObject({
      outcome: 'FAILED',
      action: { result: { ok: false, error: 'MEMORY_NOT_FOUND' } },
    });
  });

  it('rechaza la misma entrada inválida por el agente y por la confirmación', async () => {
    const harness = createHarness();

    for (const parity of PARITY) {
      expect(() =>
        harness.registry.validateInput(parity.capabilityId, parity.valid),
      ).not.toThrow();
      expect(
        invalidArgumentsCode(harness, parity.capabilityId, parity.invalid),
      ).toBe('CAPABILITY_INVALID_ARGUMENTS');

      if (READ_IDS.includes(parity.capabilityId)) {
        continue;
      }
      const proposal = await propose({
        harness,
        capabilityId: parity.capabilityId,
        rawArguments: parity.invalid,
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

  it('confirma según la preferencia o siempre según la política de cada escritura', () => {
    const harness = createHarness();

    for (const capabilityId of REVERSIBLE_IDS) {
      const capability = harness.descriptor(capabilityId);
      expect({
        capabilityId,
        asked: harness.policy.decide({
          capability,
          confirmBeforeActions: true,
        }),
        alone: harness.policy.decide({
          capability,
          confirmBeforeActions: false,
        }),
        email: harness.policy.decide({
          capability,
          confirmBeforeActions: false,
          emailDerived: true,
        }),
      }).toEqual({
        capabilityId,
        asked: 'CONFIRM_REQUIRED',
        alone: 'AUTO_ALLOWED',
        email: 'CONFIRM_REQUIRED',
      });
    }

    for (const capabilityId of IRREVERSIBLE_IDS) {
      const capability = harness.descriptor(capabilityId);
      expect({
        capabilityId,
        alone: harness.policy.decide({
          capability,
          confirmBeforeActions: false,
        }),
        email: harness.policy.decide({
          capability,
          confirmBeforeActions: false,
          emailDerived: true,
        }),
      }).toEqual({
        capabilityId,
        alone: 'CONFIRM_REQUIRED',
        email: 'CONFIRM_REQUIRED',
      });
    }
  });

  it('con la preferencia apagada las escrituras ALWAYS quedan pendientes con su vista previa', async () => {
    const harness = createHarness({ confirmBeforeActions: false });

    for (const capabilityId of IRREVERSIBLE_IDS) {
      const parity = PARITY.find(
        (entry) => entry.capabilityId === capabilityId,
      )!;
      const proposal = await propose({
        harness,
        capabilityId,
        rawArguments: parity.valid,
      });
      expect({
        capabilityId,
        outcome: proposal.outcome,
        status: proposal.action.status,
      }).toEqual({
        capabilityId,
        outcome: 'PENDING_CONFIRMATION',
        status: 'PENDING',
      });
      expect(proposal.action.preview).toMatchObject({
        total: expect.any(Number),
      });
      const preview = proposal.action.preview as {
        summary: string;
        warnings: string[];
      };
      expect(preview.summary.trim().length).toBeGreaterThan(0);
      expect(preview.warnings.join(' ')).toContain('no se puede deshacer');
    }
  });

  it('con la preferencia apagada las reversibles se aplican y las de origen correo no', async () => {
    const harness = createHarness({ confirmBeforeActions: false });

    const memory = await propose({
      harness,
      capabilityId: 'ai_memory_update',
      rawArguments: { memoryId: 'mem-1', content: 'El café va en Ocio' },
    });
    expect(memory.outcome).toBe('EXECUTED');
    expect(harness.services.memories.update).toHaveBeenCalled();

    const compared = await propose({
      harness,
      capabilityId: 'ai_run_compare',
      rawArguments: { firstRunId: 'run-1', secondRunId: 'run-2' },
    });
    expect(compared.outcome).toBe('EXECUTED');
    expect(harness.services.evidence.compareRuns).toHaveBeenCalled();

    const fromEmail = await propose({
      harness,
      capabilityId: 'ai_run_evaluate',
      rawArguments: {},
      originType: 'AGENT_EMAIL',
    });
    expect(fromEmail.outcome).toBe('PENDING_CONFIRMATION');
    expect(harness.services.evidence.evaluateHoldout).not.toHaveBeenCalled();
  });

  it('publica vista previa en toda escritura y marca las irreversibles', async () => {
    const harness = createHarness();

    for (const capabilityId of WRITE_IDS) {
      const parity = PARITY.find(
        (entry) => entry.capabilityId === capabilityId,
      )!;
      const proposal = await propose({
        harness,
        capabilityId,
        rawArguments: parity.valid,
      });
      expect({
        capabilityId,
        outcome: proposal.outcome,
      }).toEqual({
        capabilityId,
        outcome: 'PENDING_CONFIRMATION',
      });
      const preview = proposal.action.preview as {
        summary: string;
        total: number;
        examples: unknown[];
        warnings: string[];
      };
      expect({
        capabilityId,
        hasSummary: preview.summary.trim().length > 0,
        bounded: preview.examples.length <= 10,
        total: preview.total >= 0,
      }).toEqual({
        capabilityId,
        hasSummary: true,
        bounded: true,
        total: true,
      });
      expect({
        capabilityId,
        warnsIrreversible: preview.warnings
          .join(' ')
          .includes('no se puede deshacer'),
      }).toEqual({
        capabilityId,
        warnsIrreversible: IRREVERSIBLE_IDS.includes(capabilityId),
      });
    }
  });

  it('no aplica la acción si lo afectado cambió desde que se propuso', async () => {
    const harness = createHarness();
    const proposal = await propose({
      harness,
      capabilityId: 'ai_memory_update',
      rawArguments: { memoryId: 'mem-1', content: 'El café va en Ocio' },
    });
    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');

    harness.services.setMemory(
      memoryRow({ content: 'El café va en Ocio, según otra conversación' }),
    );
    const confirmed = await harness.actions.confirm(
      USER_ID,
      proposal.action.id,
    );

    expect(confirmed.outcome).toBe('PREVIEW_CHANGED');
    expect(confirmed.action.status).toBe('PENDING');
    expect(harness.services.memories.update).not.toHaveBeenCalled();
  });

  it('rechaza el lote de verificación por encima de 20 sin verificar nada', async () => {
    const harness = createHarness();
    const messageIds = Array.from(
      { length: 21 },
      (_, index) => `message-${index}`,
    );
    const proposal = await propose({
      harness,
      capabilityId: 'ai_message_verify_batch',
      rawArguments: { messageIds, verdict: 'CONFIRMED' },
    });

    expect(proposal).toMatchObject({
      outcome: 'FAILED',
      action: {
        result: { ok: false, error: 'VERIFICATION_BATCH_TOO_LARGE' },
      },
    });
    expect(
      harness.services.evidence.verifyReviewSelection,
    ).not.toHaveBeenCalled();
    await expect(
      harness.registry.execute(CONTEXT, 'ai_message_verify_batch', {
        messageIds,
        verdict: 'CONFIRMED',
      }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_MUTATION_POLICY_REQUIRED' });
    const definition = harness.definition('ai_message_verify_batch');
    await expect(
      definition.handler?.(CONTEXT, { messageIds, verdict: 'CONFIRMED' }),
    ).rejects.toMatchObject({
      code: 'VERIFICATION_BATCH_TOO_LARGE',
      message: expect.stringContaining('20 correos'),
    });
  });

  it('no ofrece las capacidades con el módulo ai apagado', async () => {
    const harness = createHarness({ moduleEnabled: false });

    await expect(
      harness.registry.execute(CONTEXT, 'ai_signal_list', {}),
    ).rejects.toMatchObject({ code: 'CAPABILITY_UNAVAILABLE' });
    const proposal = await propose({
      harness,
      capabilityId: 'ai_memory_delete',
      rawArguments: { memoryId: 'mem-1' },
    });
    expect(proposal).toMatchObject({
      outcome: 'FAILED',
      action: { result: { ok: false, error: 'CAPABILITY_UNAVAILABLE' } },
    });
  });

  it('deja fuera el vaciado de datos, el reset del correo y las ramas de datos', () => {
    const harness = createHarness();
    const ids = harness.registry.discover().map(({ id }) => id);
    const spec = JSON.parse(
      readFileSync(join(process.cwd(), 'swagger-spec.json'), 'utf8'),
    ) as { paths: Record<string, unknown> };

    expect(spec.paths['/api/users/me/data/branches']).toBeDefined();
    expect(ids.filter((id) => /(branches|wipe|reset)/.test(id))).toEqual([]);
    expect(ids).toContain('ai_knowledge_delete');
  });
});
