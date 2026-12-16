import type { JsonObject } from '@personal-os/contracts';

/** Datos sintéticos de Inteligencia para la tanda 7 de cobertura. */
export const EVALUATION_MESSAGE_ID = 'eval-message-1';
export const EVALUATION_MESSAGE_IDS = ['eval-message-1', 'eval-message-2'];
export const EVALUATION_SIGNAL_ID = 'email-eval-message-1';
export const EVALUATION_MEMORY_ID = {
  confirmed: 'eval-memory-1',
  pending: 'eval-memory-2',
} as const;
export const EVALUATION_RUN_ID = {
  first: 'eval-run-1',
  second: 'eval-run-2',
} as const;
export const EVALUATION_GROUP_SENDER = 'avisos@banco-ejemplo.com';

function runView({
  id,
  mode,
  status,
  observationSequence,
}: {
  id: string;
  mode: string;
  status: string;
  observationSequence: string;
}): JsonObject {
  return {
    id,
    datasetId: 'eval-dataset-1',
    mode,
    status,
    observationSequence,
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
    configuration: { evaluationSet: 'HOLDOUT', frozen: true },
    metrics: {
      transactionRecall: 0.91,
      precision: 0.93,
      deterministicCoverage: 0.72,
      modelFallbackRate: 0.28,
      unknownRate: 0.04,
    },
    startedAt: '2026-12-10T10:00:00.000Z',
    completedAt: '2026-12-10T10:02:00.000Z',
    error: null,
  };
}

function signalView({ withEvidence }: { withEvidence: boolean }): JsonObject {
  return {
    id: EVALUATION_SIGNAL_ID,
    type: 'FINANCE.TRANSACTION_DETECTED',
    domain: 'FINANCE',
    status: 'ROUTED',
    sourceType: 'EMAIL_MESSAGE',
    sourceId: EVALUATION_MESSAGE_ID,
    payload: {
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      transaction: { kind: 'TRANSACTION', amount: 2600, currency: 'DOP' },
      confidence: 0.62,
      routes: ['FINANCE'],
      messageId: EVALUATION_MESSAGE_ID,
    },
    occurredAt: '2026-12-09T14:30:00.000Z',
    detectedAt: '2026-12-09T14:31:00.000Z',
    confidence: 0.62,
    ...(withEvidence
      ? {
          evidence: [
            {
              sourceType: 'EMAIL_CLASSIFICATION',
              createdAt: '2026-12-09T14:31:00.000Z',
            },
          ],
        }
      : {}),
  };
}

function memoriesView(): JsonObject {
  return {
    memories: [
      {
        id: EVALUATION_MEMORY_ID.confirmed,
        moduleSlug: 'finance',
        content: 'El café va en Comida',
        confirmed: true,
        lastUsedAt: null,
        unused: false,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: EVALUATION_MEMORY_ID.pending,
        moduleSlug: null,
        content: 'Mi cumpleaños es el 5 de marzo',
        confirmed: false,
        lastUsedAt: null,
        unused: false,
        createdAt: '2026-12-02T00:00:00.000Z',
        updatedAt: '2026-12-02T00:00:00.000Z',
      },
    ],
  };
}

export const INTELLIGENCE_READ_RESULTS: Readonly<
  Record<string, (args: JsonObject) => JsonObject>
> = {
  ai_review_queue_list: () => ({
    items: [
      {
        id: EVALUATION_MESSAGE_ID,
        receivedAt: '2026-12-09T14:30:00.000Z',
        fromAddress: EVALUATION_GROUP_SENDER,
        subject: 'Consumo con tu tarjeta',
        processingStatus: 'REVIEW_REQUIRED',
        partition: 'TRAIN',
        status: 'PENDING',
        semanticType: 'FIN_TRANSACTION',
        routes: ['FINANCE'],
        confidence: 0.62,
        verification: null,
      },
    ],
    counts: { all: 1, TRAIN: 1, VALIDATION: 0, HOLDOUT: 0 },
    hasMore: false,
    nextCursor: null,
  }),
  ai_review_group_list: () => ({
    items: [
      {
        fromAddress: EVALUATION_GROUP_SENDER,
        templateFingerprint: 'fp-banco',
        total: 12,
        pending: 3,
        pendingHoldout: 1,
        sampleSubjects: ['Consumo aprobado', 'Pago recibido'],
        sampleMessageIds: EVALUATION_MESSAGE_IDS,
      },
    ],
    page: 1,
    pageSize: 20,
    totalGroups: 1,
    hasMore: false,
  }),
  ai_run_list: () => ({
    runs: [
      runView({
        id: EVALUATION_RUN_ID.first,
        mode: 'EVALUATE',
        status: 'COMPLETED',
        observationSequence: '10',
      }),
      runView({
        id: EVALUATION_RUN_ID.second,
        mode: 'EVALUATE',
        status: 'COMPLETED',
        observationSequence: '12',
      }),
    ],
  }),
  ai_knowledge_list: () => ({
    personal: [
      {
        id: 'eval-knowledge-1',
        scope: 'USER',
        knowledgeType: 'EMAIL_SENDER',
        knowledgeKey: EVALUATION_GROUP_SENDER,
        state: 'STABLE',
        payload: {
          label: {
            relevance: true,
            semanticType: 'FIN_TRANSACTION',
            routes: ['FINANCE'],
          },
        },
        messagesSeen: 12,
        humanVerifiedCount: 3,
        promotedBy: null,
        updatedAt: '2026-12-10T00:00:00.000Z',
      },
    ],
    global: [],
  }),
  ai_knowledge_export: () => ({
    exportedAt: '2026-12-10T00:00:00.000Z',
    memories: [
      {
        id: EVALUATION_MEMORY_ID.confirmed,
        content: 'El café va en Comida',
        confirmed: true,
      },
    ],
    knowledge: [],
    runs: [],
  }),
  ai_memory_list: () => memoriesView(),
  ai_signal_list: () => ({
    signals: [signalView({ withEvidence: false })],
  }),
  ai_signal_get: () => signalView({ withEvidence: true }),
};
