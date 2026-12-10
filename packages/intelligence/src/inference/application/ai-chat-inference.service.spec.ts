import { HttpException, Logger } from '@nestjs/common';
import type { AiConversationInferenceContext } from '@personal-os/contracts';
import {
  AI_CHAT_INFERENCE_ERROR,
  AiChatInferenceService,
} from './ai-chat-inference.service';

const context: AiConversationInferenceContext = {
  userId: 'user-1',
  conversationId: 'conversation-1',
  turnKey: 'turn-1',
  callKey: '0',
  task: 'AI_CHAT',
};

function setup({ dailyCostUsd = 0 }: { dailyCostUsd?: number } = {}) {
  const prisma = {
    aiEmailDailyCost: {
      findUnique: jest
        .fn()
        .mockResolvedValue(
          dailyCostUsd === 0 ? null : { costUsd: dailyCostUsd },
        ),
    },
    aiInference: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
    },
    $executeRaw: jest.fn().mockResolvedValue(1),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation(
    (callback: (transaction: typeof prisma) => Promise<unknown>) =>
      callback(prisma),
  );
  const config = {
    getOrThrow: () => 'test-data-encryption-key-long-enough',
  };
  return {
    service: new AiChatInferenceService(prisma, config as never),
    prisma,
  };
}

function createdInference(
  prisma: ReturnType<typeof setup>['prisma'],
): Record<string, unknown> {
  return (prisma.aiInference.create.mock.calls[0][0] as { data: unknown })
    .data as Record<string, unknown>;
}

function dailyCostCharges(
  prisma: ReturnType<typeof setup>['prisma'],
): unknown[][] {
  return prisma.$executeRaw.mock.calls.filter(([strings]) =>
    String(strings).includes('INSERT INTO ai_email_daily_costs'),
  );
}

describe('AiChatInferenceService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('deja pasar el turno mientras el gasto del día no alcanza el tope', async () => {
    const { service } = setup({ dailyCostUsd: 4.99 });

    await expect(service.assertCanSpend()).resolves.toBeUndefined();
  });

  it('bloquea el turno cuando el gasto del día alcanza los 5 USD', async () => {
    const { service } = setup({ dailyCostUsd: 5 });

    await expect(service.assertCanSpend()).rejects.toBeInstanceOf(
      HttpException,
    );
    await expect(service.assertCanSpend()).rejects.toMatchObject({
      status: 429,
      response: { code: 'AI_DAILY_COST_LIMIT_REACHED' },
    });
  });

  it('registra tokens, costo, modelo, proveedor y conversación de una llamada', async () => {
    const { service, prisma } = setup();

    await service.recordSuccess({
      context,
      provider: 'Groq',
      model: 'qwen/qwen3.8-27b',
      usage: { inputTokens: 1_000, outputTokens: 1_000 },
      fallbackCount: 0,
      latencyMs: 250,
    });

    const row = createdInference(prisma);
    expect(row).toMatchObject({
      userId: 'user-1',
      task: 'AI_CHAT',
      sourceType: 'AI_CONVERSATION',
      sourceId: 'conversation-1',
      provider: 'Groq',
      model: 'qwen/qwen3.8-27b',
      status: 'SUCCEEDED',
      fallbackCount: 0,
      latencyMs: 250,
      inputTokens: 1_000,
      outputTokens: 1_000,
      costUsd: 0.0008,
    });
    expect(row.inputFingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(String(row.inputFingerprint)).not.toContain('user-1');
    const charges = dailyCostCharges(prisma);
    expect(charges).toHaveLength(1);
    expect(charges[0][2]).toBe(0.0008);
  });

  it('registra el paso al respaldo cuando la llamada usó el otro proveedor', async () => {
    const { service, prisma } = setup();

    await service.recordSuccess({
      context,
      provider: 'OpenRouter',
      model: 'deepseek/deepseek-v4-flash',
      usage: { inputTokens: 1_000, outputTokens: 1_000 },
      fallbackCount: 1,
      latencyMs: 250,
    });

    expect(createdInference(prisma)).toMatchObject({
      provider: 'OpenRouter',
      fallbackCount: 1,
    });
  });

  it('no inventa costo cuando el proveedor no informa tokens', async () => {
    const { service, prisma } = setup();

    await service.recordSuccess({
      context,
      provider: 'Groq',
      model: 'qwen/qwen3.8-27b',
      fallbackCount: 0,
      latencyMs: 90,
    });

    const row = createdInference(prisma);
    expect(row.costUsd).toBeUndefined();
    expect(row.inputTokens).toBeUndefined();
    expect(dailyCostCharges(prisma)).toHaveLength(0);
  });

  it('deja el costo vacío y avisa cuando el modelo no tiene tarifa', async () => {
    const { service, prisma } = setup();
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    await service.recordSuccess({
      context: { ...context, callKey: 'tarifa-desconocida' },
      provider: 'Groq',
      model: 'proveedor/sin-tarifa-de-chat',
      usage: { inputTokens: 1_000, outputTokens: 1_000 },
      fallbackCount: 0,
      latencyMs: 120,
    });

    const row = createdInference(prisma);
    expect(row).toMatchObject({
      model: 'proveedor/sin-tarifa-de-chat',
      inputTokens: 1_000,
      outputTokens: 1_000,
      costUsd: undefined,
    });
    expect(dailyCostCharges(prisma)).toHaveLength(0);
    expect(
      warn.mock.calls.some(([line]) =>
        String(line).includes('proveedor/sin-tarifa-de-chat'),
      ),
    ).toBe(true);
  });

  it('registra un fallo del proveedor sin costo', async () => {
    const { service, prisma } = setup();

    await service.recordFailure({
      context: { ...context, callKey: '1' },
      errorCode: AI_CHAT_INFERENCE_ERROR.PROVIDER_FAILURE,
      latencyMs: 40,
    });

    expect(createdInference(prisma)).toMatchObject({
      status: 'FAILED',
      provider: 'none',
      model: 'none',
      errorCode: AI_CHAT_INFERENCE_ERROR.PROVIDER_FAILURE,
      costUsd: undefined,
    });
    expect(dailyCostCharges(prisma)).toHaveLength(0);
  });

  it('no duplica fila ni cobro cuando la llamada del turno ya está medida', async () => {
    const { service, prisma } = setup();
    prisma.aiInference.findFirst.mockResolvedValue({ id: 'inference-1' });

    await service.recordSuccess({
      context,
      provider: 'Groq',
      model: 'qwen/qwen3.8-27b',
      usage: { inputTokens: 1_000, outputTokens: 1_000 },
      fallbackCount: 0,
      latencyMs: 250,
    });

    expect(prisma.aiInference.create).not.toHaveBeenCalled();
    expect(dailyCostCharges(prisma)).toHaveLength(0);
  });

  it('no mide ni cobra las llamadas sin turno, como las de las pruebas', async () => {
    const { service, prisma } = setup();

    await service.recordSuccess({
      provider: 'Groq',
      model: 'qwen/qwen3.8-27b',
      usage: { inputTokens: 1_000, outputTokens: 1_000 },
      fallbackCount: 0,
      latencyMs: 250,
    });

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.aiInference.create).not.toHaveBeenCalled();
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });
});
