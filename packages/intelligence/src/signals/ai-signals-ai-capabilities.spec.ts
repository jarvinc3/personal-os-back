import { NotFoundException } from '@nestjs/common';
import type {
  AiCapabilityDefinition,
  AiExecutionContext,
} from '@personal-os/contracts';
import type { PrismaService } from '@personal-os/database';
import { AiSignalsAiCapabilities } from './ai-signals-ai-capabilities';
import type { AiSignalsService } from './ai-signals.service';

const CONTEXT: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'action-1',
  correlationId: 'conversation-1',
};

const signal = {
  id: 'email-message-1',
  userId: 'user-1',
  type: 'FINANCE.TRANSACTION_DETECTED',
  domain: 'FINANCE',
  sourceType: 'EMAIL_MESSAGE',
  sourceId: 'message-1',
  payload: {
    relevance: true,
    semanticType: 'FIN_TRANSACTION',
    transaction: { kind: 'TRANSACTION', amount: 2600, currency: 'DOP' },
    confidence: 0.62,
    routes: ['FINANCE'],
    messageId: 'message-1',
  },
  status: 'ROUTED',
  priority: 62,
  confidence: 0.62,
  occurredAt: new Date('2026-12-09T14:30:00.000Z'),
  detectedAt: new Date('2026-12-09T14:31:00.000Z'),
  deduplicationKey: 'EMAIL_MESSAGE:message-1',
  correlationKey: 'user-1:email:message-1',
  createdAt: new Date('2026-12-09T14:31:00.000Z'),
  updatedAt: new Date('2026-12-09T14:31:00.000Z'),
  evidence: [
    {
      id: 'evidence-1',
      userId: 'user-1',
      signalId: 'email-message-1',
      sourceType: 'EMAIL_CLASSIFICATION',
      sourceId: 'message-1',
      excerpt: { classificationPath: 'MODEL', inferenceProvider: 'groq' },
      createdAt: new Date('2026-12-09T14:31:00.000Z'),
    },
  ],
};

function setup({
  moduleEnabled = true,
  found = signal,
}: {
  moduleEnabled?: boolean;
  found?: unknown;
} = {}) {
  const signals = {
    listForUser: jest.fn().mockResolvedValue({ data: [signal] }),
    getForUser: jest.fn((userId: string, signalId: string) => {
      if (userId !== 'user-1' || signalId !== 'email-message-1') {
        return Promise.reject(new NotFoundException('Señal no encontrada'));
      }
      return Promise.resolve(found);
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
        fullName: 'Maria Perez',
        email: 'maria@example.com',
      }),
    },
  };
  const provider = new AiSignalsAiCapabilities(
    signals as unknown as AiSignalsService,
    prisma as unknown as PrismaService,
  );
  return { provider, signals, prisma };
}

function definitionOf(
  provider: AiSignalsAiCapabilities,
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

describe('capacidades de señales del agente', () => {
  it('declara las dos lecturas sin confirmación ni acciones', () => {
    const { provider } = setup();

    for (const definition of provider.describe()) {
      expect(definition).toMatchObject({
        moduleSlug: 'ai',
        effect: 'READ',
      });
      expect(definition.actionPolicy).toBeUndefined();
      expect(definition.confirmation).toBeUndefined();
    }
  });

  it('lista señales con los campos mínimos y sin extracto ni clave de correlación', async () => {
    const { provider } = setup();

    const output = await provider.execute(CONTEXT, 'ai_signal_list', {});
    const rows = output.signals as Array<Record<string, unknown>>;

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: 'email-message-1',
      type: 'FINANCE.TRANSACTION_DETECTED',
      status: 'ROUTED',
      confidence: 0.62,
      sourceType: 'EMAIL_MESSAGE',
      sourceId: 'message-1',
      occurredAt: '2026-12-09T14:30:00.000Z',
      detectedAt: '2026-12-09T14:31:00.000Z',
    });
    expect(rows[0]).not.toHaveProperty('correlationKey');
    expect(rows[0]).not.toHaveProperty('evidence');
    expect(JSON.stringify(rows[0])).not.toContain('inferenceProvider');
  });

  it('enmascara el asunto del correo dentro del payload de la señal', async () => {
    const { provider, signals } = setup();
    signals.listForUser.mockResolvedValue({
      data: [
        {
          ...signal,
          payload: {
            ...signal.payload,
            emailSubject: 'Hola Maria Perez, escribe a maria@example.com',
          },
        },
      ],
    });

    const output = await provider.execute(CONTEXT, 'ai_signal_list', {});

    const serialized = JSON.stringify(output);
    expect(serialized).not.toContain('Maria Perez');
    expect(serialized).not.toContain('maria@example.com');
    expect(serialized).toContain('[TITULAR]');
    expect(serialized).toContain('[EMAIL]');
  });

  it('lee una señal propia con su evidencia mínima', async () => {
    const { provider } = setup();

    const output = await provider.execute(CONTEXT, 'ai_signal_get', {
      signalId: 'email-message-1',
    });

    expect(output).toMatchObject({
      id: 'email-message-1',
      status: 'ROUTED',
      occurredAt: '2026-12-09T14:30:00.000Z',
    });
    expect(output.evidence).toEqual([
      {
        sourceType: 'EMAIL_CLASSIFICATION',
        createdAt: '2026-12-09T14:31:00.000Z',
      },
    ]);
    expect(JSON.stringify(output)).not.toContain('classificationPath');
  });

  it('responde SIGNAL_NOT_FOUND para una señal ajena o inexistente', async () => {
    const { provider } = setup();

    await expect(
      provider.execute(CONTEXT, 'ai_signal_get', { signalId: 'signal-b' }),
    ).rejects.toMatchObject({ code: 'SIGNAL_NOT_FOUND' });
  });

  it('rechaza un id de señal vacío y campos desconocidos', () => {
    const { provider } = setup();
    const definition = definitionOf(provider, 'ai_signal_get');

    expect(() => definition.validateInput({ signalId: '' })).toThrow();
    expect(() =>
      definition.validateInput({ signalId: 'signal-a', extra: true }),
    ).toThrow();
  });

  it('no ofrece las lecturas con el módulo de IA apagado', async () => {
    const { provider } = setup({ moduleEnabled: false });

    await expect(provider.isAvailable(CONTEXT)).resolves.toBe(false);
  });
});
