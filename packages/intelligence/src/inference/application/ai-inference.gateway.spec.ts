import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@personal-os/config';
import type { PrismaService } from '@personal-os/database';
import {
  StructuredInferenceProviderError,
  type StructuredInferenceRequest,
} from '@personal-os/contracts';
import { AiInferenceGateway } from './ai-inference.gateway';
import type { AiProviderRateLimiter } from '../infrastructure/ai-provider-rate-limiter';
import type { AIService } from '../../shared/ai.types';

const request = (): StructuredInferenceRequest<{ value: string }> => ({
  task: 'test.structured',
  messages: [{ role: 'user', content: 'private test text' }],
  jsonSchema: {
    type: 'object',
    properties: { value: { type: 'string' } },
    required: ['value'],
  },
  validate(value) {
    if (
      typeof value !== 'object' ||
      value === null ||
      typeof (value as { value?: unknown }).value !== 'string'
    ) {
      throw new Error('invalid test output');
    }
    return { value: (value as { value: string }).value };
  },
  promptVersion: 'prompt-v1',
  schemaVersion: 'schema-v1',
  userId: 'user-1',
  sourceType: 'test',
  sourceId: 'source-1',
});

function providerFailureLogs(
  warn: jest.SpyInstance,
): Array<Record<string, unknown>> {
  return warn.mock.calls
    .map(([line]) => (typeof line === 'string' ? line : ''))
    .filter((line) => line.startsWith('AI provider failure '))
    .map(
      (line) =>
        JSON.parse(line.slice('AI provider failure '.length)) as Record<
          string,
          unknown
        >,
    );
}

function build(
  providers: AIService[],
  create = jest.fn().mockResolvedValue({}),
  acquire = jest.fn().mockResolvedValue(true),
) {
  const prisma = { aiInference: { create } } as unknown as PrismaService;
  const config = {
    getOrThrow: () => 'test-data-encryption-key-long-enough',
  } as unknown as ConfigService<Env, true>;
  const rateLimiter = { acquire } as unknown as AiProviderRateLimiter;
  return {
    gateway: new AiInferenceGateway(providers, prisma, config, rateLimiter),
    create,
    acquire,
  };
}

describe('AiInferenceGateway', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('validates structured output, fails over and writes metadata only', async () => {
    const invalid = {
      name: 'primary',
      modelForTask: () => 'model-one',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":4}',
        toolCalls: [],
      }),
    };
    const valid = {
      name: 'fallback',
      modelForTask: () => 'model-two',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '```json\n{"value":"ok"}\n```',
        toolCalls: [],
        usage: { inputTokens: 12, outputTokens: 3 },
      }),
    };
    const { gateway, create } = build([invalid, valid]);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      value: { value: 'ok' },
      provider: 'fallback',
      model: 'model-two',
      fallbackCount: 1,
      inputTokens: 12,
      outputTokens: 3,
    });
    expect(valid.chatComplete).toHaveBeenCalledWith({
      messages: expect.arrayContaining([
        expect.objectContaining({
          content: expect.stringContaining('JSON Schema'),
        }),
      ]),
      tools: undefined,
      task: 'test.structured',
    });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        task: 'test.structured',
        userId: 'user-1',
        status: 'SUCCEEDED',
        provider: 'fallback',
        fallbackCount: 1,
        inputFingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
        fingerprintVersion: 'v1',
        inputTokens: 12,
        outputTokens: 3,
        expiresAt: expect.any(Date),
      }),
    });
    const persisted = JSON.stringify(create.mock.calls[0][0]);
    expect(persisted).not.toContain('private test text');
    expect(persisted).not.toContain('"value":"ok"');
    const record = create.mock.calls[0][0].data as {
      createdAt: Date;
      expiresAt: Date;
    };
    expect(record.expiresAt.getTime() - record.createdAt.getTime()).toBe(
      90 * 24 * 60 * 60 * 1_000,
    );
  });

  it('sums the tokens of a rejected completion and the attempt that succeeded', async () => {
    const rejected = {
      name: 'primary',
      modelForTask: () => 'qwen/qwen3.8-27b',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":4}',
        toolCalls: [],
        usage: { inputTokens: 30, outputTokens: 5 },
      }),
    };
    const valid = {
      name: 'fallback',
      modelForTask: () => 'deepseek/deepseek-v4-flash',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"ok"}',
        toolCalls: [],
        usage: { inputTokens: 12, outputTokens: 3 },
      }),
    };
    const { gateway, create } = build([rejected, valid]);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      value: { value: 'ok' },
      fallbackCount: 1,
      inputTokens: 42,
      outputTokens: 8,
      // 30/5 en Groq más 12/3 en OpenRouter, cada intento con su tarifa.
      costUsd: 0.000012,
    });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        inputTokens: 42,
        outputTokens: 8,
        costUsd: 0.000012,
      }),
    });
  });

  it('leaves the cost empty and warns when the task model has no price', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const provider = {
      name: 'primary',
      modelForTask: () => 'proveedor/sin-tarifa',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"ok"}',
        toolCalls: [],
        usage: { inputTokens: 30, outputTokens: 5 },
      }),
    };
    const { gateway, create } = build([provider]);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      value: { value: 'ok' },
      inputTokens: 30,
      outputTokens: 5,
      costUsd: null,
    });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        status: 'SUCCEEDED',
        costUsd: undefined,
      }),
    });
    const warnings = warn.mock.calls
      .map(([line]) => (typeof line === 'string' ? line : ''))
      .filter((line) => line.includes('proveedor/sin-tarifa'));
    expect(warnings).toHaveLength(1);
  });

  it('reports an unknown cost when a failed attempt never returned usage', async () => {
    const failing = {
      name: 'primary',
      modelForTask: () => 'model-one',
      chat: jest.fn(),
      chatComplete: jest
        .fn()
        .mockRejectedValue(
          Object.assign(new Error('unavailable'), { status: 503 }),
        ),
    };
    const valid = {
      name: 'fallback',
      modelForTask: () => 'model-two',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"ok"}',
        toolCalls: [],
        usage: { inputTokens: 12, outputTokens: 3 },
      }),
    };
    const { gateway, create } = build([failing, valid]);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      value: { value: 'ok' },
      fallbackCount: 1,
      inputTokens: 12,
      outputTokens: 3,
      costUsd: null,
    });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        status: 'SUCCEEDED',
        costUsd: undefined,
      }),
    });
  });

  it('keeps the tokens of rejected completions when no attempt succeeds', async () => {
    const rejectedTwice = {
      content: '{"value":4}',
      toolCalls: [],
      usage: { inputTokens: 30, outputTokens: 5 },
    };
    const providers = ['primary', 'fallback'].map((name) => ({
      name,
      modelForTask: () => 'qwen/qwen3.8-27b',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue(rejectedTwice),
    }));
    const { gateway, create } = build(providers);

    await expect(gateway.infer(request())).rejects.toMatchObject({
      code: 'STRUCTURED_OUTPUT_INVALID',
      inputTokens: 60,
      outputTokens: 10,
    });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        status: 'FAILED',
        inputTokens: 60,
        outputTokens: 10,
        costUsd: 0.000018,
      }),
    });
  });

  it('honors a preferred provider ahead of the round-robin first slot', async () => {
    const first = {
      name: 'first',
      modelForTask: () => 'one',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"first"}',
        toolCalls: [],
      }),
    };
    const preferred = {
      name: 'preferred',
      modelForTask: () => 'two',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"preferred"}',
        toolCalls: [],
      }),
    };
    const { gateway } = build([first, preferred]);

    await expect(
      gateway.infer({ ...request(), preferredProvider: 'PREFERRED' }),
    ).resolves.toMatchObject({
      value: { value: 'preferred' },
      provider: 'preferred',
      fallbackCount: 0,
    });
    expect(preferred.chatComplete).toHaveBeenCalledTimes(1);
    expect(first.chatComplete).not.toHaveBeenCalled();
  });

  it('rotates the first provider across requests on the same gateway', async () => {
    const first = {
      name: 'first',
      modelForTask: () => 'one',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"first"}',
        toolCalls: [],
      }),
    };
    const second = {
      name: 'second',
      modelForTask: () => 'two',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"second"}',
        toolCalls: [],
      }),
    };
    const { gateway } = build([first, second]);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'first',
      fallbackCount: 0,
    });
    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'second',
      fallbackCount: 0,
    });
    expect(first.chatComplete).toHaveBeenCalledTimes(1);
    expect(second.chatComplete).toHaveBeenCalledTimes(1);
  });

  it('keeps the same provider rotation while each task uses its own model', async () => {
    const taskModels: Record<string, string> = {
      'test.structured': 'proveedor/modelo-de-prueba',
      'otra.tarea': 'proveedor/modelo-de-la-otra-tarea',
    };
    const first = {
      name: 'first',
      modelForTask: (task?: string) => `groq-${taskModels[task ?? '']}`,
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"first"}',
        toolCalls: [],
      }),
    };
    const second = {
      name: 'second',
      modelForTask: (task?: string) => `openrouter-${taskModels[task ?? '']}`,
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"second"}',
        toolCalls: [],
      }),
    };
    const { gateway, create } = build([first, second]);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'first',
      model: 'groq-proveedor/modelo-de-prueba',
    });
    await expect(
      gateway.infer({ ...request(), task: 'otra.tarea' }),
    ).resolves.toMatchObject({
      provider: 'second',
      model: 'openrouter-proveedor/modelo-de-la-otra-tarea',
    });
    expect(create.mock.calls.map(([input]) => input.data)).toMatchObject([
      {
        task: 'test.structured',
        provider: 'first',
        model: 'groq-proveedor/modelo-de-prueba',
      },
      {
        task: 'otra.tarea',
        provider: 'second',
        model: 'openrouter-proveedor/modelo-de-la-otra-tarea',
      },
    ]);
    expect(first.chatComplete).toHaveBeenCalledWith(
      expect.objectContaining({ task: 'test.structured' }),
    );
    expect(second.chatComplete).toHaveBeenCalledWith(
      expect.objectContaining({ task: 'otra.tarea' }),
    );
  });

  it('does not fail an inference when the telemetry write fails', async () => {
    const provider = {
      name: 'provider',
      modelForTask: () => 'model',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"ok"}',
        toolCalls: [],
      }),
    };
    const { gateway } = build(
      [provider],
      jest.fn().mockRejectedValue(new Error('database unavailable')),
    );

    await expect(gateway.infer(request())).resolves.toMatchObject({
      value: { value: 'ok' },
    });
  });

  it('sanitizes non-retryable provider errors before returning or persisting', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const provider = {
      name: 'provider',
      modelForTask: () => 'model',
      chat: jest.fn(),
      chatComplete: jest.fn().mockRejectedValue(
        Object.assign(new Error('private test text in request body'), {
          statusCode: 401,
        }),
      ),
    };
    const { gateway, create } = build([provider]);

    await expect(gateway.infer(request())).rejects.toMatchObject({
      message: 'AI inference provider unavailable',
      retryable: false,
      provider: 'provider',
      model: 'model',
      attempts: 1,
      httpStatus: 401,
    } satisfies Partial<StructuredInferenceProviderError>);
    const persisted = JSON.stringify(create.mock.calls[0][0]);
    expect(persisted).not.toContain('private test text');
    const record = create.mock.calls[0][0].data as { errorCode?: string };
    expect(record.errorCode).toBe(
      'PROVIDER_FAILURE:cause=auth:status=401:retryable=false',
    );
    expect(providerFailureLogs(warn)[0]).toMatchObject({
      provider: 'provider',
      model: 'model',
      httpStatus: 401,
      retryable: false,
      fallback: false,
      cause: 'auth',
    });
  });

  it('logs a retryable failure with fallback and hides provider secrets', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const rateLimited = {
      name: 'Groq',
      modelForTask: () => 'qwen/qwen3.8-27b',
      chat: jest.fn(),
      chatComplete: jest
        .fn()
        .mockRejectedValue(
          Object.assign(
            new Error(
              '429 Authorization: Bearer gsk_live_secret123 {"apiKey":"sk-or-v1-secret123"}',
            ),
            { status: 429 },
          ),
        ),
    };
    const fallback = {
      name: 'OpenRouter',
      modelForTask: () => 'deepseek/deepseek-v4-flash',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"ok"}',
        toolCalls: [],
      }),
    };
    const { gateway } = build([rateLimited, fallback]);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'OpenRouter',
      fallbackCount: 1,
    });
    const failure = providerFailureLogs(warn)[0];
    expect(failure).toMatchObject({
      provider: 'Groq',
      model: 'qwen/qwen3.8-27b',
      httpStatus: 429,
      retryable: true,
      fallback: true,
      cause: 'rate_limit',
    });
    expect(JSON.stringify(failure)).not.toContain('gsk_live_secret123');
    expect(JSON.stringify(failure)).not.toContain('sk-or-v1-secret123');
  });

  it('records the final failure cause and status in telemetry', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const first = {
      name: 'Groq',
      modelForTask: () => 'model-one',
      chat: jest.fn(),
      chatComplete: jest
        .fn()
        .mockRejectedValue(
          Object.assign(new Error('unavailable'), { status: 503 }),
        ),
    };
    const second = {
      name: 'OpenRouter',
      modelForTask: () => 'model-two',
      chat: jest.fn(),
      chatComplete: jest
        .fn()
        .mockRejectedValue(
          Object.assign(new Error('overloaded'), { status: 529 }),
        ),
    };
    const { gateway, create } = build([first, second]);

    await expect(gateway.infer(request())).rejects.toMatchObject({
      code: 'INFERENCE_PROVIDER_FAILURE',
      httpStatus: 529,
      attempts: 2,
      retryable: true,
    });
    const failures = providerFailureLogs(warn);
    expect(failures).toHaveLength(2);
    expect(failures[0]).toMatchObject({
      provider: 'Groq',
      httpStatus: 503,
      retryable: true,
      fallback: true,
      cause: 'server',
    });
    expect(failures[1]).toMatchObject({
      provider: 'OpenRouter',
      httpStatus: 529,
      retryable: true,
      fallback: false,
      cause: 'server',
    });
    const record = create.mock.calls[0][0].data as {
      errorCode?: string;
      fallbackCount?: number;
    };
    expect(record.errorCode).toBe(
      'PROVIDER_FAILURE:cause=server:status=529:retryable=true',
    );
    expect(record.fallbackCount).toBe(1);
  });

  it('reads SDK statusCode and fails over on a retryable HTTP response', async () => {
    const rateLimited = {
      name: 'OpenRouter',
      modelForTask: () => 'model-one',
      chat: jest.fn(),
      chatComplete: jest.fn().mockRejectedValue(
        Object.assign(new Error('private provider response'), {
          statusCode: 429,
        }),
      ),
    };
    const fallback = {
      name: 'fallback',
      modelForTask: () => 'model-two',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"ok"}',
        toolCalls: [],
      }),
    };
    const { gateway } = build([rateLimited, fallback]);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      value: { value: 'ok' },
      provider: 'fallback',
      fallbackCount: 1,
    });
    expect(rateLimited.chatComplete).toHaveBeenCalledTimes(1);
    expect(fallback.chatComplete).toHaveBeenCalledTimes(1);
  });

  it('does not write telemetry when the caller asks to skip it', async () => {
    const provider = {
      name: 'primary',
      modelForTask: () => 'model-one',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"ok"}',
        toolCalls: [],
      }),
    };
    const { gateway, create } = build([provider]);

    await expect(
      gateway.infer({ ...request(), recordTelemetry: false }),
    ).resolves.toMatchObject({ value: { value: 'ok' } });
    expect(create).not.toHaveBeenCalled();
  });

  it('names the rejected fields when the validator reports issues', async () => {
    const provider = {
      name: 'provider',
      modelForTask: () => 'model',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":4}',
        toolCalls: [],
      }),
    };
    const { gateway, create } = build([provider]);
    const zodFailure = Object.assign(new Error('invalid output'), {
      issues: [{ path: ['transaction', 'currency'], code: 'invalid_format' }],
    });

    await expect(
      gateway.infer({
        ...request(),
        validate() {
          throw zodFailure;
        },
      }),
    ).rejects.toMatchObject({
      code: 'STRUCTURED_OUTPUT_INVALID',
      detail: 'SCHEMA_VALIDATION:transaction.currency:invalid_format',
    });
    const record = create.mock.calls[0][0].data as { errorCode?: string };
    expect(record.errorCode).toBe(
      'SCHEMA_VALIDATION:transaction.currency:invalid_format',
    );
    expect(JSON.stringify(create.mock.calls[0][0])).not.toContain(
      'private test text',
    );
  });

  it('records a parse failure apart from a schema failure', async () => {
    const provider = {
      name: 'provider',
      modelForTask: () => 'model',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: 'Sin objeto JSON en la respuesta',
        toolCalls: [],
      }),
    };
    const { gateway, create } = build([provider]);

    await expect(gateway.infer(request())).rejects.toMatchObject({
      code: 'STRUCTURED_OUTPUT_INVALID',
      detail: 'INVALID_JSON',
    });
    const record = create.mock.calls[0][0].data as { errorCode?: string };
    expect(record.errorCode).toBe('INVALID_JSON');
  });

  it('reports a provider failure when an earlier invalid output left a detail', async () => {
    const invalidOutput = {
      name: 'invalid',
      modelForTask: () => 'model-one',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":4}',
        toolCalls: [],
      }),
    };
    const providerFailure = {
      name: 'unavailable',
      modelForTask: () => 'model-two',
      chat: jest.fn(),
      chatComplete: jest
        .fn()
        .mockRejectedValue(
          Object.assign(new Error('forbidden'), { statusCode: 403 }),
        ),
    };
    const { gateway, create } = build([invalidOutput, providerFailure]);

    await expect(gateway.infer(request())).rejects.toMatchObject({
      code: 'INFERENCE_PROVIDER_FAILURE',
      httpStatus: 403,
    });
    const record = create.mock.calls[0][0].data as { errorCode?: string };
    expect(record.errorCode).toBe(
      'PROVIDER_FAILURE:cause=auth:status=403:retryable=false',
    );
  });

  it('pauses a rate-limited provider and keeps serving with the next one', async () => {
    const now = Date.parse('2026-11-11T20:00:00Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const limited = {
      name: 'Groq',
      modelForTask: () => 'model-one',
      chat: jest.fn(),
      chatComplete: jest.fn().mockRejectedValue(
        Object.assign(new Error('rate limit'), {
          statusCode: 429,
          headers: new Headers({ 'retry-after': '120' }),
        }),
      ),
    };
    const healthy = {
      name: 'OpenRouter',
      modelForTask: () => 'model-two',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"ok"}',
        toolCalls: [],
      }),
    };
    const { gateway, create } = build([limited, healthy]);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'OpenRouter',
    });
    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'OpenRouter',
    });

    expect(limited.chatComplete).toHaveBeenCalledTimes(1);
    expect(healthy.chatComplete).toHaveBeenCalledTimes(2);
    const secondTelemetry = create.mock.calls[1][0].data as {
      provider: string;
    };
    expect(secondTelemetry.provider).toBe('OpenRouter');
  });

  it('parks a provider without quota and retries it after the default cooldown', async () => {
    let now = Date.parse('2026-11-11T20:00:00Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const noQuota = {
      name: 'OpenRouter',
      modelForTask: () => 'model-two',
      chat: jest.fn(),
      chatComplete: jest
        .fn()
        .mockRejectedValueOnce(
          Object.assign(new Error('requires more credits'), {
            statusCode: 402,
          }),
        )
        .mockResolvedValue({ content: '{"value":"ok"}', toolCalls: [] }),
    };
    const { gateway, create } = build([noQuota]);

    await expect(gateway.infer(request())).rejects.toMatchObject({
      code: 'INFERENCE_PROVIDER_FAILURE',
    });
    await expect(gateway.infer(request())).rejects.toMatchObject({
      code: 'INFERENCE_PROVIDER_FAILURE',
    });
    expect(noQuota.chatComplete).toHaveBeenCalledTimes(1);
    const coolingTelemetry = create.mock.calls[1][0].data as {
      errorCode?: string;
    };
    expect(coolingTelemetry.errorCode).toBe('PROVIDER_COOLDOWN');

    now += 30 * 60_000;
    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'OpenRouter',
    });
    expect(noQuota.chatComplete).toHaveBeenCalledTimes(2);
  });

  it('honors a Retry-After date before calling the paused provider again', async () => {
    let now = Date.parse('2026-11-11T20:00:00Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const limited = {
      name: 'Groq',
      modelForTask: () => 'model-one',
      chat: jest.fn(),
      chatComplete: jest
        .fn()
        .mockRejectedValueOnce(
          Object.assign(new Error('too many requests'), {
            status: 429,
            response: {
              headers: { 'Retry-After': new Date(now + 90_000).toUTCString() },
            },
          }),
        )
        .mockResolvedValue({ content: '{"value":"ok"}', toolCalls: [] }),
    };
    const { gateway } = build([limited]);

    await expect(gateway.infer(request())).rejects.toMatchObject({
      code: 'INFERENCE_PROVIDER_FAILURE',
    });
    await expect(gateway.infer(request())).rejects.toMatchObject({
      code: 'INFERENCE_PROVIDER_FAILURE',
    });
    expect(limited.chatComplete).toHaveBeenCalledTimes(1);

    now += 91_000;
    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'Groq',
    });
  });

  it('skips a saturated provider and calls the next one', async () => {
    const saturated = {
      name: 'Groq',
      modelForTask: () => 'model-one',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"ok"}',
        toolCalls: [],
      }),
    };
    const available = {
      name: 'OpenRouter',
      modelForTask: () => 'model-two',
      chat: jest.fn(),
      chatComplete: jest.fn().mockResolvedValue({
        content: '{"value":"ok"}',
        toolCalls: [],
      }),
    };
    const acquire = jest
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const { gateway } = build([saturated, available], undefined, acquire);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'OpenRouter',
    });
    expect(saturated.chatComplete).not.toHaveBeenCalled();
    expect(available.chatComplete).toHaveBeenCalledTimes(1);
  });

  it('fails without calling any provider when every provider is saturated', async () => {
    const groq = {
      name: 'Groq',
      modelForTask: () => 'model-one',
      chat: jest.fn(),
      chatComplete: jest.fn(),
    };
    const openRouter = {
      name: 'OpenRouter',
      modelForTask: () => 'model-two',
      chat: jest.fn(),
      chatComplete: jest.fn(),
    };
    const acquire = jest.fn().mockResolvedValue(false);
    const { gateway } = build([groq, openRouter], undefined, acquire);

    await expect(gateway.infer(request())).rejects.toMatchObject({
      code: 'INFERENCE_PROVIDER_FAILURE',
    });
    expect(groq.chatComplete).not.toHaveBeenCalled();
    expect(openRouter.chatComplete).not.toHaveBeenCalled();
  });
});
