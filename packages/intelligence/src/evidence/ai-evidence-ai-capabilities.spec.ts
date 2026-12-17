import { BadRequestException, NotFoundException } from '@nestjs/common';
import type {
  AiCapabilityDefinition,
  AiExecutionContext,
} from '@personal-os/contracts';
import type { PrismaService } from '@personal-os/database';
import { AiEvidenceAiCapabilities } from './ai-evidence-ai-capabilities';
import type { AiEvidenceService } from './ai-evidence.service';

const CONTEXT: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'action-1',
  correlationId: 'conversation-1',
};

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

function queueItem() {
  return {
    id: 'message-1',
    receivedAt: new Date('2026-12-09T14:30:00.000Z'),
    fromAddress: 'avisos@banco.com',
    fromDomain: 'banco.com',
    subject: 'Consumo con tu tarjeta',
    contentFingerprint: 'fingerprint-1',
    processingStatus: 'REVIEW_REQUIRED',
    templateFingerprint: 'fp-banco',
    partition: 'TRAIN',
    status: 'PENDING',
    semanticType: 'FIN_TRANSACTION',
    routes: ['FINANCE'],
    confidence: 0.62,
    verification: null,
  };
}

function setup({ moduleEnabled = true }: { moduleEnabled?: boolean } = {}) {
  const evidence = {
    reviewQueue: jest.fn().mockResolvedValue({
      items: [queueItem()],
      counts: { all: 1, TRAIN: 1, VALIDATION: 0, HOLDOUT: 0 },
      hasMore: false,
      nextCursor: null,
    }),
    listReviewGroups: jest.fn().mockResolvedValue({
      items: [
        {
          fromAddress: 'avisos@banco.com',
          templateFingerprint: 'fp-banco',
          total: 2,
          pending: 2,
          pendingHoldout: 0,
          sampleSubjects: ['Consumo'],
          sampleMessageIds: ['message-1'],
        },
      ],
      page: 1,
      pageSize: 20,
      totalGroups: 1,
      hasMore: false,
    }),
    verifyReviewGroup: jest.fn().mockResolvedValue({
      verified: 2,
      holdoutExcluded: 0,
      alreadyVerified: 0,
      requeued: 1,
    }),
    previewReviewGroupVerification: jest.fn().mockResolvedValue({
      fromAddress: 'avisos@banco.com',
      templateFingerprint: 'fp-banco',
      pending: 2,
      holdoutExcluded: 1,
      alreadyVerified: 0,
      samples: [
        {
          id: 'message-1',
          subject: 'Consumo',
          fromAddress: 'avisos@banco.com',
        },
      ],
    }),
    verifyReviewSelection: jest.fn().mockResolvedValue({
      verified: 2,
      alreadyVerified: 0,
      requeued: 2,
    }),
    previewReviewSelectionVerification: jest.fn().mockResolvedValue({
      total: 2,
      samples: [
        {
          id: 'message-1',
          subject: 'Consumo',
          fromAddress: 'avisos@banco.com',
        },
        { id: 'message-2', subject: 'Pago', fromAddress: 'avisos@banco.com' },
      ],
    }),
    verifyMessage: jest.fn().mockResolvedValue({
      sequence: '8',
      verifierRole: 'USER',
      targetType: 'EMAIL_MESSAGE',
      targetId: 'message-1',
      verdict: 'CORRECTED',
      correctedPayload: { relevance: true },
      notes: null,
      isGroundTruth: false,
      requeued: 1,
      createdAt: new Date('2026-12-10T11:00:00.000Z'),
    }),
    previewMessageVerification: jest.fn().mockResolvedValue({
      id: 'message-1',
      subject: 'Consumo con tu tarjeta',
      fromAddress: 'avisos@banco.com',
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
  const prisma = {
    userModule: {
      findFirst: jest
        .fn()
        .mockResolvedValue(moduleEnabled ? { id: 'um-ai' } : null),
    },
    user: {
      findUnique: jest.fn().mockResolvedValue({
        fullName: 'Titular de Prueba',
        email: 'titular@example.com',
      }),
    },
  };
  const config = {
    get: jest.fn((key: string) =>
      key === 'AI_EMAIL_BANK_SENDER_DOMAINS' ? ['banco.com'] : undefined,
    ),
  };
  const provider = new AiEvidenceAiCapabilities(
    evidence as unknown as AiEvidenceService,
    prisma as unknown as PrismaService,
    config as never,
  );
  return { provider, evidence, prisma };
}

function definitionOf(
  provider: AiEvidenceAiCapabilities,
  capabilityId: string,
): AiCapabilityDefinition {
  const definition = provider
    .describe()
    .find((candidate) => candidate.id === capabilityId);
  if (!definition) {
    throw new Error(`El módulo de IA no declara ${capabilityId}`);
  }
  return definition;
}

const MESSAGE_IDS = Array.from(
  { length: 21 },
  (_, index) => `message-${index}`,
);

describe('capacidades de revisión y corridas del agente', () => {
  it('declara las ocho herramientas con su efecto y confirmación', () => {
    const { provider } = setup();
    const definitions = provider.describe();

    expect(definitions.map(({ id }) => id)).toEqual([
      'ai_review_queue_list',
      'ai_review_group_list',
      'ai_review_group_verify',
      'ai_message_verify_batch',
      'ai_message_verify',
      'ai_run_list',
      'ai_run_evaluate',
      'ai_run_compare',
    ]);
    for (const id of [
      'ai_review_queue_list',
      'ai_review_group_list',
      'ai_run_list',
    ]) {
      expect(definitionOf(provider, id)).toMatchObject({
        moduleSlug: 'ai',
        effect: 'READ',
      });
    }
    for (const id of [
      'ai_review_group_verify',
      'ai_message_verify_batch',
      'ai_message_verify',
    ]) {
      expect(definitionOf(provider, id)).toMatchObject({
        moduleSlug: 'ai',
        effect: 'WRITE',
        reversibility: 'IRREVERSIBLE',
        confirmation: 'ALWAYS',
      });
      expect(definitionOf(provider, id).undo).toBeUndefined();
      expect(typeof definitionOf(provider, id).preview).toBe('function');
    }
    for (const id of ['ai_run_evaluate', 'ai_run_compare']) {
      expect(definitionOf(provider, id)).toMatchObject({
        moduleSlug: 'ai',
        effect: 'WRITE',
        reversibility: 'REVERSIBLE',
        confirmation: 'USER_PREFERENCE',
        undoOffered: false,
      });
      expect(typeof definitionOf(provider, id).preview).toBe('function');
    }
  });

  it('lee la cola con los campos mínimos y sin huellas internas', async () => {
    const { provider, evidence } = setup();

    const output = await provider.execute(CONTEXT, 'ai_review_queue_list', {});
    const items = output.items as Array<Record<string, unknown>>;

    expect(evidence.reviewQueue).toHaveBeenCalledWith('user-1', {});
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'message-1',
      receivedAt: '2026-12-09T14:30:00.000Z',
      fromAddress: 'avisos@banco.com',
      subject: 'Consumo con tu tarjeta',
      processingStatus: 'REVIEW_REQUIRED',
      partition: 'TRAIN',
      status: 'PENDING',
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
      confidence: 0.62,
    });
    expect(items[0]).not.toHaveProperty('fromDomain');
    expect(items[0]).not.toHaveProperty('contentFingerprint');
    expect(output).toMatchObject({
      counts: { all: 1, TRAIN: 1, VALIDATION: 0, HOLDOUT: 0 },
      hasMore: false,
      nextCursor: null,
    });
  });

  it('enmascara la PII del titular en la cola de revisión', async () => {
    const { provider, evidence, prisma } = setup();
    prisma.user.findUnique.mockResolvedValue({
      fullName: 'Maria Perez',
      email: 'maria@example.com',
    });
    evidence.reviewQueue.mockResolvedValue({
      items: [
        {
          ...queueItem(),
          fromAddress: 'avisos@banco.com',
          subject: 'Hola Maria Perez, escribe a maria@example.com',
        },
      ],
      counts: { all: 1, TRAIN: 1, VALIDATION: 0, HOLDOUT: 0 },
      hasMore: false,
      nextCursor: null,
    });

    const output = await provider.execute(CONTEXT, 'ai_review_queue_list', {});

    const serialized = JSON.stringify(output);
    expect(serialized).not.toContain('Maria Perez');
    expect(serialized).not.toContain('maria@example.com');
    expect(serialized).toContain('[TITULAR]');
    expect(serialized).toContain('[EMAIL]');
    expect(serialized).toContain('avisos@banco.com');
  });

  it('rechaza filtros de cola inválidos con la misma regla del DTO', () => {
    const { provider } = setup();
    const definition = definitionOf(provider, 'ai_review_queue_list');

    expect(() => definition.validateInput({ confidenceMin: 2 })).toThrow();
    expect(() =>
      definition.validateInput({ dateFrom: '2026-13-40' }),
    ).toThrow();
    expect(() => definition.validateInput({ route: 'OTRO' })).toThrow();
    expect(() =>
      definition.validateInput({ dateFrom: '2026-12-10', status: ['PENDING'] }),
    ).not.toThrow();
  });

  it('lista los grupos de revisión paginados', async () => {
    const { provider, evidence } = setup();

    const output = await provider.execute(CONTEXT, 'ai_review_group_list', {
      page: 1,
      pageSize: 20,
    });

    expect(evidence.listReviewGroups).toHaveBeenCalledWith('user-1', {
      page: 1,
      pageSize: 20,
    });
    expect(output).toMatchObject({
      totalGroups: 1,
      hasMore: false,
    });
  });

  it('muestra en la vista previa del grupo los correos y la etiqueta resultante', async () => {
    const { provider } = setup();
    const definition = definitionOf(provider, 'ai_review_group_verify');

    const preview = await definition.preview?.(CONTEXT, {
      fromAddress: 'avisos@banco.com',
      templateFingerprint: 'fp-banco',
      verdict: 'CONFIRMED',
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
    });

    expect(preview?.total).toBe(2);
    expect(preview?.summary).toContain('Se verifican 2 correos pendientes');
    expect(preview?.summary).toContain(
      'Confirmado: relevante · FIN_TRANSACTION · rutas FINANCE',
    );
    expect(preview?.examples[0]?.label).toContain('avisos@banco.com');
    expect(preview?.examples[1]).toEqual({
      label: 'Consumo',
      detail:
        'avisos@banco.com · Confirmado: relevante · FIN_TRANSACTION · rutas FINANCE',
    });
    expect(preview?.warnings[0]).toContain('no se puede deshacer');
  });

  it('verifica el grupo y devuelve el resultado de la ruta', async () => {
    const { provider, evidence } = setup();
    const definition = definitionOf(provider, 'ai_review_group_verify');

    const output = await definition.handler?.(CONTEXT, {
      fromAddress: 'avisos@banco.com',
      verdict: 'CONFIRMED',
    });

    expect(evidence.verifyReviewGroup).toHaveBeenCalledWith('user-1', {
      fromAddress: 'avisos@banco.com',
      verdict: 'CONFIRMED',
    });
    expect(output).toEqual({
      verified: 2,
      holdoutExcluded: 0,
      alreadyVerified: 0,
      requeued: 1,
    });
  });

  it('traduce el grupo ajeno o inexistente a REVIEW_GROUP_NOT_FOUND', async () => {
    const { provider, evidence } = setup();
    evidence.previewReviewGroupVerification.mockRejectedValue(
      new NotFoundException('Grupo de revisión no encontrado'),
    );
    evidence.verifyReviewGroup.mockRejectedValue(
      new NotFoundException('Grupo de revisión no encontrado'),
    );
    const definition = definitionOf(provider, 'ai_review_group_verify');

    await expect(
      definition.preview?.(CONTEXT, {
        fromAddress: 'otro@banco.com',
        verdict: 'CONFIRMED',
      }),
    ).rejects.toMatchObject({ code: 'REVIEW_GROUP_NOT_FOUND' });
    await expect(
      definition.handler?.(CONTEXT, {
        fromAddress: 'otro@banco.com',
        verdict: 'CONFIRMED',
      }),
    ).rejects.toMatchObject({ code: 'REVIEW_GROUP_NOT_FOUND' });
  });

  it('rechaza el lote por encima de 20 con un motivo en español y no verifica', async () => {
    const { provider, evidence } = setup();
    const definition = definitionOf(provider, 'ai_message_verify_batch');
    const args = { messageIds: MESSAGE_IDS, verdict: 'CONFIRMED' };

    await expect(definition.preview?.(CONTEXT, args)).rejects.toMatchObject({
      code: 'VERIFICATION_BATCH_TOO_LARGE',
      message: expect.stringContaining('20 correos'),
    });
    await expect(definition.handler?.(CONTEXT, args)).rejects.toMatchObject({
      code: 'VERIFICATION_BATCH_TOO_LARGE',
      message: expect.stringContaining('lotes de 20'),
    });
    expect(evidence.verifyReviewSelection).not.toHaveBeenCalled();
    expect(evidence.previewReviewSelectionVerification).not.toHaveBeenCalled();
  });

  it('muestra la vista previa del lote y verifica los correos elegidos', async () => {
    const { provider, evidence } = setup();
    const definition = definitionOf(provider, 'ai_message_verify_batch');
    const args = {
      messageIds: ['message-1', 'message-2'],
      verdict: 'CORRECTED',
      semanticType: 'FIN_TRANSACTION',
      transaction: { kind: 'TRANSACTION', amount: 2600, currency: 'DOP' },
      notes: 'Es un consumo',
    };

    const preview = await definition.preview?.(CONTEXT, args);
    expect(preview?.total).toBe(2);
    expect(preview?.examples).toHaveLength(2);
    expect(preview?.examples[0]?.detail).toContain('Corregido');
    expect(preview?.warnings[0]).toContain('no se puede deshacer');

    const output = await definition.handler?.(CONTEXT, args);
    expect(evidence.verifyReviewSelection).toHaveBeenCalledWith('user-1', args);
    expect(output).toEqual({
      verified: 2,
      alreadyVerified: 0,
      requeued: 2,
    });
  });

  it('traduce el correo del lote ajeno a EMAIL_MESSAGE_NOT_FOUND', async () => {
    const { provider, evidence } = setup();
    evidence.verifyReviewSelection.mockRejectedValue(
      new NotFoundException('Uno o más correos no se encontraron'),
    );
    const definition = definitionOf(provider, 'ai_message_verify_batch');

    await expect(
      definition.handler?.(CONTEXT, {
        messageIds: ['message-1'],
        verdict: 'CONFIRMED',
      }),
    ).rejects.toMatchObject({ code: 'EMAIL_MESSAGE_NOT_FOUND' });
  });

  it('verifica un correo con su vista previa y devuelve la fila serializada', async () => {
    const { provider, evidence } = setup();
    const definition = definitionOf(provider, 'ai_message_verify');
    const args = {
      messageId: 'message-1',
      verdict: 'CORRECTED',
      relevance: true,
    };

    const preview = await definition.preview?.(CONTEXT, args);
    expect(preview?.summary).toContain('Consumo con tu tarjeta');
    expect(preview?.warnings[0]).toContain('no se puede deshacer');

    const output = await definition.handler?.(CONTEXT, args);
    expect(evidence.verifyMessage).toHaveBeenCalledWith('user-1', 'message-1', {
      verdict: 'CORRECTED',
      relevance: true,
    });
    expect(output).toMatchObject({
      sequence: '8',
      targetId: 'message-1',
      verdict: 'CORRECTED',
      requeued: 1,
      createdAt: '2026-12-10T11:00:00.000Z',
    });
  });

  it('responde EMAIL_MESSAGE_NOT_FOUND para un correo ajeno', async () => {
    const { provider, evidence } = setup();
    evidence.verifyMessage.mockRejectedValue(
      new NotFoundException('Mensaje no encontrado'),
    );
    const definition = definitionOf(provider, 'ai_message_verify');

    await expect(
      definition.handler?.(CONTEXT, {
        messageId: 'message-ajeno',
        verdict: 'CONFIRMED',
      }),
    ).rejects.toMatchObject({ code: 'EMAIL_MESSAGE_NOT_FOUND' });
  });

  it('lista, evalúa y compara corridas con fechas normalizadas', async () => {
    const { provider, evidence } = setup();

    const listed = await provider.execute(CONTEXT, 'ai_run_list', {});
    expect((listed.runs as Array<Record<string, unknown>>)[0]).toMatchObject({
      id: 'run-1',
      startedAt: '2026-12-10T10:00:00.000Z',
      completedAt: '2026-12-10T10:02:00.000Z',
    });

    const evaluated = await definitionOf(provider, 'ai_run_evaluate').handler?.(
      CONTEXT,
      {},
    );
    expect(evidence.evaluateHoldout).toHaveBeenCalledWith('user-1');
    expect(evaluated).toMatchObject({
      id: 'run-3',
      startedAt: '2026-12-10T10:00:00.000Z',
    });

    const compared = await definitionOf(provider, 'ai_run_compare').handler?.(
      CONTEXT,
      { firstRunId: 'run-1', secondRunId: 'run-2' },
    );
    expect(evidence.compareRuns).toHaveBeenCalledWith(
      'user-1',
      'run-1',
      'run-2',
    );
    expect(compared).toMatchObject({
      comparable: true,
      warning: null,
      deltas: { precision: 0.02 },
      first: { id: 'run-1' },
      second: { id: 'run-2' },
    });
  });

  it('las corridas siguen la preferencia y su vista previa no se declara irreversible', async () => {
    const { provider } = setup();
    const evaluate = definitionOf(provider, 'ai_run_evaluate');
    const preview = await evaluate.preview?.(CONTEXT, {});

    expect(preview?.summary).toContain('HOLDOUT');
    expect(preview?.warnings.join(' ')).not.toContain('no se puede deshacer');
    expect(preview?.warnings.join(' ')).toContain('presupuesto de IA');
  });

  it('traduce la corrida ajena y los identificadores repetidos', async () => {
    const { provider, evidence } = setup();
    evidence.compareRuns.mockRejectedValueOnce(
      new NotFoundException('Run no encontrado'),
    );
    evidence.compareRuns.mockRejectedValueOnce(
      new BadRequestException('Selecciona dos runs distintos'),
    );
    const definition = definitionOf(provider, 'ai_run_compare');

    await expect(
      definition.handler?.(CONTEXT, {
        firstRunId: 'run-ajena',
        secondRunId: 'run-2',
      }),
    ).rejects.toMatchObject({ code: 'ANALYSIS_RUN_NOT_FOUND' });
    await expect(
      definition.preview?.(CONTEXT, {
        firstRunId: 'run-1',
        secondRunId: 'run-1',
      }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_INVALID_ARGUMENTS' });
  });

  it('no ofrece las capacidades con el módulo de IA apagado', async () => {
    const { provider } = setup({ moduleEnabled: false });

    await expect(provider.isAvailable(CONTEXT)).resolves.toBe(false);
  });
});
