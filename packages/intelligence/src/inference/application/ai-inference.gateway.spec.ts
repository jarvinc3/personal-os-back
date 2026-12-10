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
import { readAiTaskModels, type AiTaskModels } from '../ai-models';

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

type ProviderStub = AIService & { chatComplete: jest.Mock };

function provider(
  name: 'Groq' | 'OpenRouter',
  model: string,
  chatComplete: jest.Mock = jest.fn(),
): ProviderStub {
  return {
    name,
    modelForTask: () => model,
    chatComplete,
  };
}

function completion(
  content = '{"value":"ok"}',
  usage?: { inputTokens?: number; outputTokens?: number },
) {
  return { content, toolCalls: [], usage };
}

function providerError(status: number, message = 'unavailable') {
  return Object.assign(new Error(message), { status, statusCode: status });
}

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
  {
    create = jest.fn().mockResolvedValue({}),
    acquire = jest.fn().mockResolvedValue(true),
    models = readAiTaskModels(() => undefined),
  }: {
    create?: jest.Mock;
    acquire?: jest.Mock;
    models?: AiTaskModels;
  } = {},
) {
  const prisma = { aiInference: { create } } as unknown as PrismaService;
  const config = {
    getOrThrow: () => 'test-data-encryption-key-long-enough',
  } as unknown as ConfigService<Env, true>;
  const rateLimiter = { acquire } as unknown as AiProviderRateLimiter;
  return {
    gateway: new AiInferenceGateway(
      providers,
      prisma,
      config,
      rateLimiter,
      models,
    ),
    create,
    acquire,
  };
}

describe('AiInferenceGateway', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('uses the task primary for every call instead of rotating', async () => {
    const groq = provider(
      'Groq',
      'qwen/qwen3.8-27b',
      jest.fn().mockResolvedValue(completion()),
    );
    const openRouter = provider(
      'OpenRouter',
      'deepseek/deepseek-v4-flash',
      jest.fn().mockResolvedValue(completion()),
    );
    const { gateway, create } = build([groq, openRouter]);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'Groq',
      model: 'qwen/qwen3.8-27b',
      fallbackCount: 0,
    });
    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'Groq',
      fallbackCount: 0,
    });

    expect(groq.chatComplete).toHaveBeenCalledTimes(2);
    expect(openRouter.chatComplete).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('uses the primary provider configured for the task', async () => {
    const models = readAiTaskModels(() => undefined);
    const withOpenRouterPrimary: AiTaskModels = {
      ...models,
      defaultPrimary: 'openRouter',
    };
    const groq = provider(
      'Groq',
      'qwen/qwen3.8-27b',
      jest.fn().mockResolvedValue(completion()),
    );
    const openRouter = provider(
      'OpenRouter',
      'deepseek/deepseek-v4-flash',
      jest.fn().mockResolvedValue(completion()),
    );
    const { gateway } = build([groq, openRouter], {
      models: withOpenRouterPrimary,
    });

    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'OpenRouter',
      model: 'deepseek/deepseek-v4-flash',
      fallbackCount: 0,
    });
    expect(groq.chatComplete).not.toHaveBeenCalled();
  });

  it('validates structured output, fails over and writes metadata only', async () => {
    const invalid = provider(
      'Groq',
      'model-one',
      jest.fn().mockResolvedValue(completion('{"value":4}')),
    );
    const valid = provider(
      'OpenRouter',
      'model-two',
      jest.fn().mockResolvedValue(
        completion('```json\n{"value":"ok"}\n```', {
          inputTokens: 12,
          outputTokens: 3,
        }),
      ),
    );
    const { gateway, create } = build([invalid, valid]);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      value: { value: 'ok' },
      provider: 'OpenRouter',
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
        provider: 'OpenRouter',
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
    const rejected = provider(
      'Groq',
      'qwen/qwen3.8-27b',
      jest
        .fn()
        .mockResolvedValue(
          completion('{"value":4}', { inputTokens: 30, outputTokens: 5 }),
        ),
    );
    const valid = provider(
      'OpenRouter',
      'deepseek/deepseek-v4-flash',
      jest
        .fn()
        .mockResolvedValue(
          completion('{"value":"ok"}', { inputTokens: 12, outputTokens: 3 }),
        ),
    );
    const { gateway, create } = build([rejected, valid]);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      value: { value: 'ok' },
      provider: 'OpenRouter',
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
    const groq = provider(
      'Groq',
      'proveedor/sin-tarifa',
      jest
        .fn()
        .mockResolvedValue(
          completion('{"value":"ok"}', { inputTokens: 30, outputTokens: 5 }),
        ),
    );
    const { gateway, create } = build([groq]);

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
    const failing = provider(
      'Groq',
      'model-one',
      jest.fn().mockRejectedValue(providerError(503)),
    );
    const valid = provider(
      'OpenRouter',
      'model-two',
      jest
        .fn()
        .mockResolvedValue(
          completion('{"value":"ok"}', { inputTokens: 12, outputTokens: 3 }),
        ),
    );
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
    const rejected = {
      content: '{"value":4}',
      toolCalls: [],
      usage: { inputTokens: 30, outputTokens: 5 },
    };
    const groq = provider(
      'Groq',
      'qwen/qwen3.8-27b',
      jest.fn().mockResolvedValue(rejected),
    );
    const openRouter = provider(
      'OpenRouter',
      'qwen/qwen3.8-27b',
      jest.fn().mockResolvedValue(rejected),
    );
    const { gateway, create } = build([groq, openRouter]);

    await expect(gateway.infer(request())).rejects.toMatchObject({
      code: 'STRUCTURED_OUTPUT_INVALID',
      inputTokens: 60,
      outputTokens: 10,
    });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        status: 'FAILED',
        fallbackCount: 1,
        inputTokens: 60,
        outputTokens: 10,
        costUsd: 0.000018,
      }),
    });
  });

  it('honors a preferred provider and counts it as the primary', async () => {
    const groq = provider(
      'Groq',
      'one',
      jest.fn().mockResolvedValue(completion('{"value":"groq"}')),
    );
    const preferred = provider(
      'OpenRouter',
      'two',
      jest.fn().mockResolvedValue(completion('{"value":"preferred"}')),
    );
    const { gateway } = build([groq, preferred]);

    await expect(
      gateway.infer({ ...request(), preferredProvider: 'OpenRouter' }),
    ).resolves.toMatchObject({
      value: { value: 'preferred' },
      provider: 'OpenRouter',
      fallbackCount: 0,
    });
    expect(preferred.chatComplete).toHaveBeenCalledTimes(1);
    expect(groq.chatComplete).not.toHaveBeenCalled();
  });

  it('uses the backup after a 429 and returns to the primary when the cooldown ends', async () => {
    let now = Date.parse('2026-11-11T20:00:00Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const limited = provider(
      'Groq',
      'model-one',
      jest
        .fn()
        .mockRejectedValueOnce(
          Object.assign(providerError(429), {
            headers: new Headers({ 'retry-after': '120' }),
          }),
        )
        .mockResolvedValue(completion()),
    );
    const healthy = provider(
      'OpenRouter',
      'model-two',
      jest.fn().mockResolvedValue(completion()),
    );
    const { gateway, create } = build([limited, healthy]);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'OpenRouter',
      fallbackCount: 1,
    });
    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'OpenRouter',
      fallbackCount: 1,
    });
    expect(limited.chatComplete).toHaveBeenCalledTimes(1);
    expect(healthy.chatComplete).toHaveBeenCalledTimes(2);
    const secondTelemetry = create.mock.calls[1][0].data as {
      provider: string;
      fallbackCount: number;
    };
    expect(secondTelemetry).toMatchObject({
      provider: 'OpenRouter',
      fallbackCount: 1,
    });

    now += 121_000;
    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'Groq',
      fallbackCount: 0,
    });
    expect(limited.chatComplete).toHaveBeenCalledTimes(2);
  });

  it('parks a provider without quota and retries it after the default cooldown', async () => {
    let now = Date.parse('2026-11-11T20:00:00Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const noQuota = provider(
      'OpenRouter',
      'model-two',
      jest
        .fn()
        .mockRejectedValueOnce(providerError(402, 'requires more credits'))
        .mockResolvedValue(completion()),
    );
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
      fallbackCount: 1,
    });
    expect(noQuota.chatComplete).toHaveBeenCalledTimes(2);
  });

  it('honors a Retry-After date before calling the paused provider again', async () => {
    let now = Date.parse('2026-11-11T20:00:00Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const limited = provider(
      'Groq',
      'model-one',
      jest
        .fn()
        .mockRejectedValueOnce(
          Object.assign(providerError(429, 'too many requests'), {
            response: {
              headers: { 'Retry-After': new Date(now + 90_000).toUTCString() },
            },
          }),
        )
        .mockResolvedValue(completion()),
    );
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
      fallbackCount: 0,
    });
  });

  it('does not fail an inference when the telemetry write fails', async () => {
    const groq = provider(
      'Groq',
      'model',
      jest.fn().mockResolvedValue(completion()),
    );
    const { gateway } = build([groq], {
      create: jest.fn().mockRejectedValue(new Error('database unavailable')),
    });

    await expect(gateway.infer(request())).resolves.toMatchObject({
      value: { value: 'ok' },
    });
  });

  it('sanitizes non-retryable provider errors before returning or persisting', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const groq = provider(
      'Groq',
      'model',
      jest
        .fn()
        .mockRejectedValue(
          providerError(401, 'private test text in request body'),
        ),
    );
    const { gateway, create } = build([groq]);

    await expect(gateway.infer(request())).rejects.toMatchObject({
      message: 'AI inference provider unavailable',
      retryable: false,
      provider: 'Groq',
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
      provider: 'Groq',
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
    const groq = provider(
      'Groq',
      'qwen/qwen3.8-27b',
      jest
        .fn()
        .mockRejectedValue(
          providerError(
            429,
            '429 Authorization: Bearer gsk_live_secret123 {"apiKey":"sk-or-v1-secret123"}',
          ),
        ),
    );
    const openRouter = provider(
      'OpenRouter',
      'deepseek/deepseek-v4-flash',
      jest.fn().mockResolvedValue(completion()),
    );
    const { gateway } = build([groq, openRouter]);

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
    const groq = provider(
      'Groq',
      'model-one',
      jest.fn().mockRejectedValue(providerError(503)),
    );
    const openRouter = provider(
      'OpenRouter',
      'model-two',
      jest.fn().mockRejectedValue(providerError(529, 'overloaded')),
    );
    const { gateway, create } = build([groq, openRouter]);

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

  it('reads the SDK statusCode and fails over on a retryable HTTP response', async () => {
    const rateLimited = provider(
      'Groq',
      'model-one',
      jest.fn().mockRejectedValue(
        Object.assign(new Error('private provider response'), {
          statusCode: 429,
        }),
      ),
    );
    const fallback = provider(
      'OpenRouter',
      'model-two',
      jest.fn().mockResolvedValue(completion()),
    );
    const { gateway } = build([rateLimited, fallback]);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      value: { value: 'ok' },
      provider: 'OpenRouter',
      fallbackCount: 1,
    });
    expect(rateLimited.chatComplete).toHaveBeenCalledTimes(1);
    expect(fallback.chatComplete).toHaveBeenCalledTimes(1);
  });

  it('does not write telemetry when the caller asks to skip it', async () => {
    const groq = provider(
      'Groq',
      'model-one',
      jest.fn().mockResolvedValue(completion()),
    );
    const { gateway, create } = build([groq]);

    await expect(
      gateway.infer({ ...request(), recordTelemetry: false }),
    ).resolves.toMatchObject({ value: { value: 'ok' } });
    expect(create).not.toHaveBeenCalled();
  });

  it('names the rejected fields when the validator reports issues', async () => {
    const groq = provider(
      'Groq',
      'model',
      jest.fn().mockResolvedValue(completion('{"value":4}')),
    );
    const { gateway, create } = build([groq]);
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
    const groq = provider(
      'Groq',
      'model',
      jest
        .fn()
        .mockResolvedValue(completion('Sin objeto JSON en la respuesta')),
    );
    const { gateway, create } = build([groq]);

    await expect(gateway.infer(request())).rejects.toMatchObject({
      code: 'STRUCTURED_OUTPUT_INVALID',
      detail: 'INVALID_JSON',
    });
    const record = create.mock.calls[0][0].data as { errorCode?: string };
    expect(record.errorCode).toBe('INVALID_JSON');
  });

  it('reports a provider failure when an earlier invalid output left a detail', async () => {
    const invalidOutput = provider(
      'Groq',
      'model-one',
      jest.fn().mockResolvedValue(completion('{"value":4}')),
    );
    const providerFailure = provider(
      'OpenRouter',
      'model-two',
      jest.fn().mockRejectedValue(providerError(403, 'forbidden')),
    );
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

  it('skips a saturated provider and calls the backup', async () => {
    const saturated = provider(
      'Groq',
      'model-one',
      jest.fn().mockResolvedValue(completion()),
    );
    const available = provider(
      'OpenRouter',
      'model-two',
      jest.fn().mockResolvedValue(completion()),
    );
    const acquire = jest
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const { gateway } = build([saturated, available], { acquire });

    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'OpenRouter',
      fallbackCount: 1,
    });
    expect(saturated.chatComplete).not.toHaveBeenCalled();
    expect(available.chatComplete).toHaveBeenCalledTimes(1);
  });

  it('fails without calling any provider when every provider is saturated', async () => {
    const groq = provider('Groq', 'model-one');
    const openRouter = provider('OpenRouter', 'model-two');
    const acquire = jest.fn().mockResolvedValue(false);
    const { gateway } = build([groq, openRouter], { acquire });

    await expect(gateway.infer(request())).rejects.toMatchObject({
      code: 'INFERENCE_PROVIDER_FAILURE',
    });
    expect(groq.chatComplete).not.toHaveBeenCalled();
    expect(openRouter.chatComplete).not.toHaveBeenCalled();
  });

  it('uses the backup from the start when the primary provider has no client', async () => {
    const openRouter = provider(
      'OpenRouter',
      'model-two',
      jest.fn().mockResolvedValue(completion()),
    );
    const { gateway } = build([openRouter]);

    await expect(gateway.infer(request())).resolves.toMatchObject({
      provider: 'OpenRouter',
      fallbackCount: 1,
    });
  });

  it('reports NO_PROVIDER when the pool is empty', async () => {
    const { gateway } = build([]);

    await expect(gateway.infer(request())).rejects.toMatchObject({
      code: 'INFERENCE_PROVIDER_FAILURE',
      attempts: 0,
    });
  });
});
