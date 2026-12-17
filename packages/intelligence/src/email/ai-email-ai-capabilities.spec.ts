import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { AiCapabilityDefinition } from '@personal-os/contracts';
import { AiEmailAiCapabilities } from './ai-email-ai-capabilities';
import { UNTRUSTED_EMAIL_OPEN } from '../shared/untrusted-email';

const CONTEXT = {
  userId: 'user-1',
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

const PROPOSAL_ID = '7d7d7d7d-7d7d-4d7d-8d7d-7d7d7d7d7d7d';
const MESSAGE_ID = '8e8e8e8e-8e8e-4e8e-8e8e-8e8e8e8e8e8e';

const WRITES = {
  userPreference: [
    'ai_email_sync',
    'ai_email_sync_bhd',
    'ai_email_sample_import_start',
    'ai_product_proposal_discover',
  ],
  always: [
    'ai_product_proposal_update',
    'ai_product_proposal_approve',
    'ai_product_proposal_discard',
  ],
};

function proposalView(overrides: Record<string, unknown> = {}) {
  return {
    id: PROPOSAL_ID,
    productType: 'ACCOUNT' as const,
    status: 'PENDING' as const,
    matchedProductId: null,
    matchedProductIds: [],
    draft: {
      productType: 'ACCOUNT' as const,
      name: 'Cuenta BHD ****0016',
      lastFour: '0016',
      currency: 'DOP',
      accountType: 'SAVINGS',
      cardType: null,
      network: null,
      accountId: null,
      accountNumberProvided: false,
      institution: {
        name: 'BHD',
        type: 'bank',
        domain: 'bhd.com.do',
        country: 'DO',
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

function setup({
  nodeEnv = 'development',
  moduleEnabled = true,
}: {
  nodeEnv?: string;
  moduleEnabled?: boolean;
} = {}) {
  const email = {
    dashboard: jest.fn().mockResolvedValue({
      connection: { connected: true, emailAddress: 'qa@example.com' },
      counters: { importedMessages: 4, recentMessages: 2 },
      receivedRange: {
        firstMessageAt: new Date('2026-12-01T00:00:00.000Z'),
        latestMessageAt: new Date('2026-12-10T00:00:00.000Z'),
      },
      role: 'USER',
    }),
    listMessages: jest.fn().mockResolvedValue({
      items: [
        {
          id: MESSAGE_ID,
          receivedAt: new Date('2026-12-10T09:00:00.000Z'),
          fromAddress: 'alertas@bhd.com.do',
          fromDomain: 'bhd.com.do',
          subject: 'Consumo con tarjeta',
          processingStatus: 'PROCESSED',
          contentFingerprint: 'fingerprint',
          classificationProvider: 'Groq',
          classificationModel: 'model-1',
        },
      ],
      hasMore: false,
      nextCursor: null,
    }),
    getMessage: jest.fn().mockResolvedValue({
      id: MESSAGE_ID,
      userId: 'user-1',
      receivedAt: new Date('2026-12-10T09:00:00.000Z'),
      fromAddress: 'alertas@bhd.com.do',
      fromDomain: 'bhd.com.do',
      subject: 'Consumo con tarjeta',
      processingStatus: 'PROCESSED',
      contentFingerprint: 'fingerprint',
      templateFingerprint: 'template',
      classificationProvider: 'Groq',
      classificationModel: 'model-1',
      classification: {
        relevance: true,
        semanticType: 'FIN_TRANSACTION',
        routes: ['FINANCE'],
        confidence: 0.9,
        transaction: { amount: 2600, merchant: 'Supermercado' },
      },
      content: {
        rawBody: 'CUERPO CRUDO',
        sanitizedBody: 'CUERPO SANEADO',
        snippet: 'resumen',
      },
      provenance: { observations: [], verifications: [] },
      classifications: [],
    }),
    createAuthorizationUrl: jest
      .fn()
      .mockReturnValue('https://accounts.google.com/o/oauth2/v2/auth'),
    oauthDiagnostics: jest.fn().mockReturnValue({
      configured: true,
      provider: 'GMAIL',
      scopes: ['gmail.readonly'],
      status: 'ready',
    }),
  };
  const sync = {
    getSyncSnapshotForUser: jest.fn().mockResolvedValue({
      syncProgress: { status: 'completed' },
      syncInProgress: false,
    }),
    syncForUser: jest.fn().mockResolvedValue({
      connected: true,
      syncStarted: true,
    }),
    syncScopedBhdForUser: jest.fn().mockResolvedValue({
      connected: true,
      query: 'from:bhd.com.do',
      found: 2,
      imported: 1,
      skipped: 1,
      nextPageToken: null,
      estimatedTotal: 2,
    }),
  };
  const usage = {
    getUsage: jest.fn().mockResolvedValue({
      range: { days: 7, from: '2026-12-04', to: '2026-12-10' },
      totals: { calls: 1 },
    }),
  };
  const evidence = {
    datasetSummary: jest.fn().mockResolvedValue({
      id: 'dataset-1',
      name: 'EMAIL_V1',
      partitions: { TRAIN: 3, VALIDATION: 1, HOLDOUT: 1 },
    }),
  };
  const view = proposalView();
  const proposals = {
    list: jest.fn().mockResolvedValue([view]),
    get: jest.fn().mockResolvedValue(view),
    update: jest.fn().mockResolvedValue(proposalView({ status: 'PENDING' })),
    approve: jest.fn().mockResolvedValue({
      ...view,
      status: 'APPROVED',
      approvedProductId: 'account-1',
      approval: {
        duplicate: false,
        productId: 'account-1',
        reevaluatedSignals: 2,
      },
    }),
    discard: jest.fn().mockResolvedValue(proposalView({ status: 'DISCARDED' })),
    discover: jest.fn().mockResolvedValue({
      scanned: 2,
      limit: 200,
      limitReached: false,
      created: 1,
      evidenceAdded: 1,
      ignored: 0,
      alreadyExists: 0,
      ambiguous: 0,
      proposals: [view],
    }),
    firstEvidenceMessageId: jest.fn().mockResolvedValue(MESSAGE_ID),
  };
  const sampleImport = {
    start: jest.fn().mockResolvedValue({
      id: 'job-1',
      status: 'QUEUED',
      dryRun: true,
      progress: { processed: 0, total: 1 },
      result: null,
      error: null,
      createdAt: '2026-12-10T10:00:00.000Z',
      startedAt: null,
      finishedAt: null,
    }),
    getForUser: jest.fn().mockResolvedValue({
      id: 'job-1',
      status: 'COMPLETED',
      dryRun: true,
      progress: { processed: 1, total: 1 },
      result: null,
      error: null,
      createdAt: '2026-12-10T10:00:00.000Z',
      startedAt: '2026-12-10T10:00:01.000Z',
      finishedAt: '2026-12-10T10:00:02.000Z',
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
    get: jest.fn((key: string) => {
      if (key === 'AI_EMAIL_BANK_SENDER_DOMAINS') {
        return ['bhd.com.do'];
      }
      return key === 'NODE_ENV' ? nodeEnv : undefined;
    }),
  };
  const provider = new AiEmailAiCapabilities(
    email as never,
    sync as never,
    usage as never,
    evidence as never,
    proposals as never,
    sampleImport as never,
    prisma as never,
    config as never,
  );
  const definitionOf = (capabilityId: string): AiCapabilityDefinition => {
    const definition = provider
      .describe()
      .find((candidate) => candidate.id === capabilityId);
    if (!definition) {
      throw new Error(`El módulo ai no declara ${capabilityId}`);
    }
    return definition;
  };
  return {
    provider,
    definitionOf,
    email,
    sync,
    usage,
    evidence,
    proposals,
    sampleImport,
    prisma,
  };
}

describe('AiEmailAiCapabilities', () => {
  it('declara las 16 herramientas del módulo ai con sus políticas', () => {
    const { provider, definitionOf } = setup();
    const ids = provider.describe().map((definition) => definition.id);

    expect(ids).toEqual([
      'ai_email_dashboard_get',
      'ai_email_message_list',
      'ai_email_message_get',
      'ai_email_usage_get',
      'ai_email_dataset_get',
      'ai_email_connection_diagnostics',
      'ai_product_proposal_list',
      'ai_email_sample_import_status',
      'ai_email_connect_link',
      'ai_email_sync',
      'ai_email_sync_bhd',
      'ai_email_sample_import_start',
      'ai_product_proposal_discover',
      'ai_product_proposal_update',
      'ai_product_proposal_approve',
      'ai_product_proposal_discard',
    ]);
    for (const id of ids) {
      const definition = definitionOf(id);
      expect(definition.moduleSlug).toBe('ai');
      expect(definition.title).toBeTruthy();
      if (definition.effect === 'READ') {
        expect(definition.reversibility).toBeUndefined();
      }
    }
    for (const id of WRITES.userPreference) {
      expect(definitionOf(id)).toMatchObject({
        effect: 'WRITE',
        reversibility: 'REVERSIBLE',
        confirmation: 'USER_PREFERENCE',
        undoOffered: false,
      });
      expect(typeof definitionOf(id).preview).toBe('function');
    }
    expect(definitionOf('ai_product_proposal_update')).toMatchObject({
      effect: 'WRITE',
      reversibility: 'REVERSIBLE',
      confirmation: 'ALWAYS',
      undoOffered: false,
    });
    for (const id of [
      'ai_product_proposal_approve',
      'ai_product_proposal_discard',
    ]) {
      expect(definitionOf(id)).toMatchObject({
        effect: 'WRITE',
        reversibility: 'IRREVERSIBLE',
        confirmation: 'ALWAYS',
      });
      expect(definitionOf(id).undo).toBeUndefined();
      expect(typeof definitionOf(id).preview).toBe('function');
    }
    expect(definitionOf('ai_email_connect_link').effect).toBe('READ');
  });

  it('solo está disponible con el módulo ai encendido', async () => {
    const enabled = setup({ moduleEnabled: true });
    const disabled = setup({ moduleEnabled: false });

    await expect(enabled.provider.isAvailable(CONTEXT)).resolves.toBe(true);
    await expect(disabled.provider.isAvailable(CONTEXT)).resolves.toBe(false);
  });

  it('en producción las operaciones del piloto responden como no disponibles', async () => {
    const { definitionOf, proposals, sampleImport, sync } = setup({
      nodeEnv: 'production',
    });

    await expect(
      definitionOf('ai_email_sample_import_status').handler?.(CONTEXT, {
        jobId: 'job-1',
      }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_UNAVAILABLE' });
    await expect(
      definitionOf('ai_email_sync_bhd').handler?.(CONTEXT, {
        dateFrom: '2026-12-01T00:00:00.000Z',
        dateTo: '2026-12-07T00:00:00.000Z',
      }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_UNAVAILABLE' });
    await expect(
      definitionOf('ai_email_sample_import_start').preview?.(CONTEXT, {
        dryRun: true,
        selection: { messageIds: ['message-1'] },
      }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_UNAVAILABLE' });
    await expect(
      definitionOf('ai_product_proposal_list').handler?.(CONTEXT, {}),
    ).rejects.toMatchObject({ code: 'CAPABILITY_UNAVAILABLE' });
    expect(proposals.list).not.toHaveBeenCalled();
    expect(sampleImport.getForUser).not.toHaveBeenCalled();
    expect(sync.syncScopedBhdForUser).not.toHaveBeenCalled();
    // Las capacidades fuera del piloto siguen disponibles.
    await expect(
      definitionOf('ai_email_dashboard_get').handler?.(CONTEXT, {}),
    ).resolves.toHaveProperty('connection');
    await expect(
      definitionOf('ai_email_connect_link').handler?.(CONTEXT, {}),
    ).resolves.toEqual({
      authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    });
  });

  it('el dashboard combina el estado del correo y el avance de la sincronización', async () => {
    const { definitionOf, email } = setup();

    const dashboard = await definitionOf('ai_email_dashboard_get').handler?.(
      CONTEXT,
      {},
    );

    expect(email.dashboard).toHaveBeenCalledWith('user-1');
    expect(dashboard).toMatchObject({
      connection: {
        connected: true,
        syncProgress: { status: 'completed' },
        syncInProgress: false,
      },
      counters: { importedMessages: 4, recentMessages: 2 },
    });
    expect(
      (dashboard as { receivedRange: { firstMessageAt: string } }).receivedRange
        .firstMessageAt,
    ).toBe('2026-12-01T00:00:00.000Z');
  });

  it('lista correos con campos mínimos, texto delimitado y sin cuerpo', async () => {
    const { definitionOf, email } = setup();

    const page = await definitionOf('ai_email_message_list').handler?.(
      CONTEXT,
      { q: ' consumo ', status: 'PROCESSED', limit: 10 },
    );

    expect(email.listMessages).toHaveBeenCalledWith({
      userId: 'user-1',
      cursor: undefined,
      limit: 10,
      q: 'consumo',
      status: 'PROCESSED',
    });
    const items = (page as { items: Array<Record<string, unknown>> }).items;
    expect(items[0]).toMatchObject({
      id: MESSAGE_ID,
      receivedAt: '2026-12-10T09:00:00.000Z',
      processingStatus: 'PROCESSED',
      classification: { provider: 'Groq', model: 'model-1' },
    });
    expect(String(items[0]?.subject)).toContain(UNTRUSTED_EMAIL_OPEN);
    expect(String(items[0]?.fromAddress)).toContain(UNTRUSTED_EMAIL_OPEN);
    expect(JSON.stringify(page)).not.toContain('fingerprint');
    expect(JSON.stringify(page)).not.toContain('CUERPO');
  });

  it('enmascara la PII del titular en las vistas de correo del agente', async () => {
    const { definitionOf, email, prisma } = setup();
    prisma.user.findUnique.mockResolvedValue({
      fullName: 'Maria Perez',
      email: 'maria@example.com',
    });
    email.listMessages.mockResolvedValue({
      items: [
        {
          id: MESSAGE_ID,
          receivedAt: new Date('2026-12-10T09:00:00.000Z'),
          fromAddress: 'alertas@bhd.com.do',
          fromDomain: 'bhd.com.do',
          subject: 'Hola Maria Perez, escribe a maria@example.com',
          processingStatus: 'PROCESSED',
          contentFingerprint: 'fingerprint',
          classificationProvider: 'Groq',
          classificationModel: 'model-1',
        },
      ],
      hasMore: false,
      nextCursor: null,
    });

    const page = await definitionOf('ai_email_message_list').handler?.(
      CONTEXT,
      {},
    );

    const serialized = JSON.stringify(page);
    expect(serialized).not.toContain('Maria Perez');
    expect(serialized).not.toContain('maria@example.com');
    expect(serialized).toContain('[TITULAR]');
    expect(serialized).toContain('[EMAIL]');
    expect(serialized).toContain('alertas@bhd.com.do');
  });

  it('el detalle de un correo nunca incluye cuerpo, destinatarios ni encabezados', async () => {
    const { definitionOf, email } = setup();

    const message = await definitionOf('ai_email_message_get').handler?.(
      CONTEXT,
      { messageId: MESSAGE_ID },
    );

    expect(email.getMessage).toHaveBeenCalledWith('user-1', MESSAGE_ID);
    expect(Object.keys(message as object).sort()).toEqual([
      'classification',
      'classificationModel',
      'classificationProvider',
      'fromAddress',
      'id',
      'processingStatus',
      'receivedAt',
      'subject',
    ]);
    expect(message).toMatchObject({
      id: MESSAGE_ID,
      classificationProvider: 'Groq',
      classificationModel: 'model-1',
      classification: {
        relevance: true,
        semanticType: 'FIN_TRANSACTION',
        routes: ['FINANCE'],
        confidence: 0.9,
      },
    });
    const serialized = JSON.stringify(message);
    expect(serialized).toContain(UNTRUSTED_EMAIL_OPEN);
    expect(serialized).not.toContain('CUERPO');
    expect(serialized).not.toContain('rawBody');
    expect(serialized).not.toContain('provenance');
    expect(serialized).not.toContain('Supermercado');
  });

  it('responde no encontrado con un id ajeno o inexistente', async () => {
    const { definitionOf, email, proposals, sampleImport } = setup();
    email.getMessage.mockRejectedValue(
      new NotFoundException('Mensaje no encontrado'),
    );
    proposals.get.mockRejectedValue(
      new NotFoundException('Propuesta no encontrada'),
    );
    sampleImport.getForUser.mockRejectedValue(
      new NotFoundException('Trabajo no encontrado'),
    );

    await expect(
      definitionOf('ai_email_message_get').handler?.(CONTEXT, {
        messageId: 'ajeno',
      }),
    ).rejects.toMatchObject({ code: 'EMAIL_MESSAGE_NOT_FOUND' });
    await expect(
      definitionOf('ai_email_sample_import_status').handler?.(CONTEXT, {
        jobId: 'ajeno',
      }),
    ).rejects.toMatchObject({ code: 'EMAIL_SAMPLE_IMPORT_NOT_FOUND' });
    await expect(
      definitionOf('ai_product_proposal_discard').preview?.(CONTEXT, {
        proposalId: 'ajeno',
      }),
    ).rejects.toMatchObject({ code: 'EMAIL_PRODUCT_PROPOSAL_NOT_FOUND' });
  });

  it('normaliza los días de uso como la ruta REST', async () => {
    const { definitionOf, usage } = setup();

    await definitionOf('ai_email_usage_get').handler?.(CONTEXT, {});
    await definitionOf('ai_email_usage_get').handler?.(CONTEXT, { days: 30 });
    await definitionOf('ai_email_usage_get').handler?.(CONTEXT, { days: 99 });
    await definitionOf('ai_email_usage_get').handler?.(CONTEXT, {
      days: 'semana',
    });

    expect(usage.getUsage.mock.calls.map(([input]) => input.days)).toEqual([
      7, 30, 30, 7,
    ]);
  });

  it('delega el dataset y el diagnóstico sin datos sensibles', async () => {
    const { definitionOf, evidence, email } = setup();

    await expect(
      definitionOf('ai_email_dataset_get').handler?.(CONTEXT, {}),
    ).resolves.toEqual({
      id: 'dataset-1',
      name: 'EMAIL_V1',
      partitions: { TRAIN: 3, VALIDATION: 1, HOLDOUT: 1 },
    });
    await expect(
      definitionOf('ai_email_connection_diagnostics').handler?.(CONTEXT, {}),
    ).resolves.toEqual({
      configured: true,
      provider: 'GMAIL',
      scopes: ['gmail.readonly'],
      status: 'ready',
    });
    expect(evidence.datasetSummary).toHaveBeenCalledWith('user-1');
    expect(email.oauthDiagnostics).toHaveBeenCalledTimes(1);
  });

  it('entrega el enlace de conexión con el mismo período y filtro que la ruta', async () => {
    const { definitionOf, email } = setup();

    const connectionLink = await definitionOf(
      'ai_email_connect_link',
    ).handler?.(CONTEXT, {
      period: 'LAST_MONTH',
      senderFilter: 'bhd.com.do',
    });

    expect(email.createAuthorizationUrl).toHaveBeenCalledWith({
      userId: 'user-1',
      period: 'LAST_MONTH',
      senderFilter: 'bhd.com.do',
    });
    expect(connectionLink).toEqual({
      authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    });
    await expect(
      definitionOf('ai_email_connect_link').handler?.(CONTEXT, {
        period: 'THIS_YEAR',
      }),
    ).rejects.toThrow();
  });

  it('lista propuestas con evidencia mínima y el texto del correo delimitado', async () => {
    const { definitionOf, proposals } = setup();

    const proposalPage = await definitionOf(
      'ai_product_proposal_list',
    ).handler?.(CONTEXT, { status: 'PENDING' });

    expect(proposals.list).toHaveBeenCalledWith('user-1', 'PENDING');
    const listed = proposalPage as {
      proposals: Array<{
        id: string;
        draft: Record<string, unknown>;
        evidence: Array<Record<string, unknown>>;
      }>;
    };
    expect(listed.proposals[0]?.id).toBe(PROPOSAL_ID);
    expect(listed.proposals[0]?.draft).toMatchObject({
      name: 'Cuenta BHD ****0016',
      lastFour: '0016',
      institution: { name: 'BHD', matchedInstitutionId: 'institution-1' },
    });
    expect(listed.proposals[0]?.draft).not.toHaveProperty(
      'accountNumberCiphertext',
    );
    expect(String(listed.proposals[0]?.evidence[0]?.subject)).toContain(
      UNTRUSTED_EMAIL_OPEN,
    );
    expect(JSON.stringify(proposalPage)).not.toContain('rawBody');
  });

  it('busca propuestas y muestra una vista previa con su tope', async () => {
    const { definitionOf, proposals } = setup();

    const preview = await definitionOf(
      'ai_product_proposal_discover',
    ).preview?.(CONTEXT, { messageIds: [MESSAGE_ID], limit: 20 });
    expect(preview).toMatchObject({
      total: 20,
      summary:
        'Se buscan propuestas de producto en hasta 20 correos procesados',
    });
    expect(preview?.warnings.join(' ')).toContain('propuestas');

    const discovery = await definitionOf(
      'ai_product_proposal_discover',
    ).handler?.(CONTEXT, { messageIds: [MESSAGE_ID], limit: 20 });
    expect(proposals.discover).toHaveBeenCalledWith({
      userId: 'user-1',
      messageIds: [MESSAGE_ID],
      limit: 20,
    });
    expect(discovery).toMatchObject({ scanned: 2, created: 1 });
  });

  it('edita una propuesta con vista previa y siempre confirmación', async () => {
    const { definitionOf, proposals } = setup();
    const definition = definitionOf('ai_product_proposal_update');

    const preview = await definition.preview?.(CONTEXT, {
      proposalId: PROPOSAL_ID,
      name: 'Ahorros BHD',
    });
    expect(preview?.summary).toContain('Ahorros BHD');
    expect(preview?.summary).toContain('nombre');
    expect(preview?.examples[0]).toEqual({
      label: 'Ahorros BHD',
      detail: 'Cuenta en BHD · ****0016',
    });
    expect(definition.emailOrigin).toBeInstanceOf(Function);
    await expect(
      definition.emailOrigin?.(CONTEXT, { proposalId: PROPOSAL_ID }),
    ).resolves.toBe(MESSAGE_ID);

    const updatedProposal = await definition.handler?.(CONTEXT, {
      proposalId: PROPOSAL_ID,
      name: 'Ahorros BHD',
    });
    expect(proposals.update).toHaveBeenCalledWith('user-1', PROPOSAL_ID, {
      name: 'Ahorros BHD',
    });
    expect(updatedProposal).toMatchObject({
      id: PROPOSAL_ID,
      status: 'PENDING',
    });
    expect(() =>
      definition.validateInput({ proposalId: PROPOSAL_ID, lastFour: '12' }),
    ).toThrow();
  });

  it('aprobar muestra el producto y la institución y agrupa el paso de Finanzas', async () => {
    const { definitionOf, proposals } = setup();
    const definition = definitionOf('ai_product_proposal_approve');

    const preview = await definition.preview?.(CONTEXT, {
      proposalId: PROPOSAL_ID,
    });
    expect(preview).toEqual({
      summary:
        'Se crea la cuenta Cuenta BHD ****0016 en BHD al aprobar la propuesta',
      total: 1,
      examples: [
        { label: 'Cuenta BHD ****0016', detail: 'Cuenta en BHD · ****0016' },
      ],
      warnings: [expect.stringMatching(/^Esta acción no se puede deshacer/)],
    });
    const linkedPreview = await definition.preview?.(CONTEXT, {
      proposalId: PROPOSAL_ID,
      productId: '11111111-1111-4111-8111-111111111111',
    });
    expect(linkedPreview?.summary).toContain('vincula');

    await expect(
      definition.handler?.(CONTEXT, { proposalId: PROPOSAL_ID }),
    ).resolves.toMatchObject({
      approval: { productId: 'account-1', duplicate: false },
      proposal: { status: 'APPROVED' },
    });
    expect(proposals.approve).toHaveBeenCalledWith({
      userId: 'user-1',
      proposalId: PROPOSAL_ID,
      productId: undefined,
    });

    await expect(
      definition.plan?.(CONTEXT, { proposalId: PROPOSAL_ID }),
    ).resolves.toEqual([
      {
        capabilityId: 'ai_product_proposal_approve',
        arguments: { proposalId: PROPOSAL_ID },
      },
      {
        capabilityId: 'finance_email_product_create',
        arguments: { proposalId: PROPOSAL_ID },
      },
    ]);
    await expect(
      definition.plan?.(CONTEXT, {
        proposalId: PROPOSAL_ID,
        productId: '11111111-1111-4111-8111-111111111111',
      }),
    ).resolves.toBeNull();
    expect(() =>
      definition.validateInput({
        proposalId: PROPOSAL_ID,
        productId: 'no-es-uuid',
      }),
    ).toThrow();
  });

  it('descartar una propuesta avisa que no se puede deshacer', async () => {
    const { definitionOf, proposals } = setup();
    const definition = definitionOf('ai_product_proposal_discard');

    const preview = await definition.preview?.(CONTEXT, {
      proposalId: PROPOSAL_ID,
    });
    expect(preview?.warnings[0]).toMatch(/^Esta acción no se puede deshacer/);
    expect(preview?.summary).toBe(
      'Se descarta la propuesta de cuenta Cuenta BHD ****0016 de BHD',
    );
    await expect(
      definition.handler?.(CONTEXT, { proposalId: PROPOSAL_ID }),
    ).resolves.toMatchObject({ id: PROPOSAL_ID, status: 'DISCARDED' });
    expect(proposals.discard).toHaveBeenCalledWith('user-1', PROPOSAL_ID);
  });

  it('sincroniza el correo con vista previa y sin inversa ofrecida', async () => {
    const { definitionOf, sync } = setup();
    const definition = definitionOf('ai_email_sync');

    const preview = await definition.preview?.(CONTEXT, {});
    expect(preview?.warnings.join(' ')).toContain('presupuesto de IA');
    const syncOutcome = await definition.handler?.(CONTEXT, {});
    expect(sync.syncForUser).toHaveBeenCalledWith('user-1');
    expect(syncOutcome).toEqual({ connected: true, syncStarted: true });
  });

  it('sincroniza BHD con la ventana, el tope por defecto y el token de página', async () => {
    const { definitionOf, sync } = setup();
    const definition = definitionOf('ai_email_sync_bhd');
    const input = {
      dateFrom: '2026-12-01T00:00:00.000Z',
      dateTo: '2026-12-07T00:00:00.000Z',
    };

    const preview = await definition.preview?.(CONTEXT, input);
    expect(preview).toMatchObject({ total: 100 });

    await definition.handler?.(CONTEXT, {
      ...input,
      maxMessages: 25,
      pageToken: 'page-2',
    });
    expect(sync.syncScopedBhdForUser).toHaveBeenCalledWith('user-1', {
      dateFrom: new Date('2026-12-01T00:00:00.000Z'),
      dateTo: new Date('2026-12-07T00:00:00.000Z'),
      maxMessages: 25,
      pageToken: 'page-2',
    });
    expect(() =>
      definition.validateInput({
        dateFrom: '2026-12-07T00:00:00.000Z',
        dateTo: '2026-12-01T00:00:00.000Z',
      }),
    ).toThrow();
  });

  it('inicia y consulta una muestra de correos con validación del DTO', async () => {
    const { definitionOf, sampleImport } = setup();
    const start = definitionOf('ai_email_sample_import_start');
    const status = definitionOf('ai_email_sample_import_status');

    const startPreview = await start.preview?.(CONTEXT, {
      dryRun: true,
      selection: {
        sender: 'bhd.com.do',
        dateFrom: '2026-12-01T00:00:00.000Z',
        dateTo: '2026-12-07T00:00:00.000Z',
      },
    });
    expect(startPreview?.summary).toContain('bhd.com.do');

    await start.handler?.(CONTEXT, {
      dryRun: false,
      selection: {
        messageIds: [MESSAGE_ID],
      },
    });
    expect(sampleImport.start).toHaveBeenCalledWith({
      userId: 'user-1',
      dryRun: false,
      selection: {
        messageIds: [MESSAGE_ID],
        sender: undefined,
        dateFrom: undefined,
        dateTo: undefined,
      },
    });
    await expect(
      status.handler?.(CONTEXT, { jobId: 'job-1' }),
    ).resolves.toMatchObject({
      id: 'job-1',
      status: 'COMPLETED',
    });
    expect(sampleImport.getForUser).toHaveBeenCalledWith('user-1', 'job-1');
    expect(() =>
      start.validateInput({
        dryRun: true,
        selection: {
          messageIds: [MESSAGE_ID],
          sender: 'bhd.com.do',
        },
      }),
    ).toThrow();
  });

  it('convierte conflictos de propuestas en su código de dominio', async () => {
    const { definitionOf, proposals } = setup();
    proposals.discard.mockRejectedValue(
      new ConflictException('La propuesta no está pendiente'),
    );

    await expect(
      definitionOf('ai_product_proposal_discard').handler?.(CONTEXT, {
        proposalId: PROPOSAL_ID,
      }),
    ).rejects.toMatchObject({ code: 'EMAIL_PRODUCT_PROPOSAL_CONFLICT' });
  });

  it('responde CAPABILITY_INVALID_ARGUMENTS ante una entrada inválida en servicios', async () => {
    const { definitionOf, email } = setup();
    email.listMessages.mockRejectedValue(
      new BadRequestException('Cursor inválido'),
    );

    await expect(
      definitionOf('ai_email_message_list').handler?.(CONTEXT, {
        cursor: 'roto',
      }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_INVALID_ARGUMENTS' });
  });
});
