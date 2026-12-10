/* eslint-disable @typescript-eslint/prefer-promise-reject-errors -- providers may reject with non-Error values and the pool must survive them */
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { AiService } from './ai.service';
import type {
  AIService as AIProviderClient,
  ChatCompletionResult,
  ChatMessage,
} from '../../shared/ai.types';

const MESSAGES: ChatMessage[] = [{ role: 'user', content: 'Hola' }];

const NON_RETRYABLE_STATUS = 400;
const RETRYABLE_STATUS = 429;

function createProvider(
  name: 'Groq' | 'OpenRouter',
  extras: Partial<AIProviderClient> = {},
): AIProviderClient {
  return {
    name,
    modelForTask: () => `${name}-model`,
    ...extras,
  };
}

function providerError(status: number): Error & { status: number } {
  return Object.assign(new Error(`provider failed with status ${status}`), {
    status,
  });
}

function completion(content = 'ok'): ChatCompletionResult {
  return { content, toolCalls: [] };
}

describe('AiService', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    jest.restoreAllMocks();
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
      return;
    }
    process.env.NODE_ENV = originalNodeEnv;
  });

  describe('onModuleInit', () => {
    it('skips the failure in test mode when no provider is configured', () => {
      process.env.NODE_ENV = 'test';

      expect(() => new AiService([]).onModuleInit()).not.toThrow();
    });

    it('fails fast outside test mode when no provider is configured', () => {
      process.env.NODE_ENV = 'production';

      expect(() => new AiService([]).onModuleInit()).toThrow(
        /No AI providers configured/,
      );
    });

    it('accepts a configured pool', () => {
      const service = new AiService([createProvider('Groq')]);

      expect(() => service.onModuleInit()).not.toThrow();
    });

    it('warns when a task primary provider has no configured client', () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const service = new AiService([createProvider('OpenRouter')]);

      service.onModuleInit();

      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(
          'AI task AI_CHAT primary provider Groq is not configured: using OpenRouter',
        ),
      );
    });
  });

  describe('chatComplete', () => {
    it('rejects when there is no provider available', async () => {
      const service = new AiService([]);

      await expect(
        service.chatComplete({ messages: MESSAGES }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    it('skips providers without chatComplete support', async () => {
      const service = new AiService([
        createProvider('Groq'),
        createProvider('OpenRouter', {
          chatComplete: () => Promise.resolve(completion('hecho')),
        }),
      ]);

      await expect(
        service.chatComplete({ messages: MESSAGES }),
      ).resolves.toEqual({
        content: 'hecho',
        toolCalls: [],
        provider: 'OpenRouter',
        model: 'OpenRouter-model',
        fallbackCount: 1,
      });
    });

    it('keeps using the primary across calls', async () => {
      const service = new AiService([
        createProvider('Groq', {
          chatComplete: () => Promise.resolve(completion('groq')),
        }),
        createProvider('OpenRouter', {
          chatComplete: () => Promise.resolve(completion('fallback')),
        }),
      ]);

      await expect(
        service.chatComplete({ messages: MESSAGES }),
      ).resolves.toMatchObject({
        provider: 'Groq',
        fallbackCount: 0,
      });
      await expect(
        service.chatComplete({ messages: MESSAGES }),
      ).resolves.toMatchObject({
        provider: 'Groq',
        fallbackCount: 0,
      });
    });

    it('moves the preferred provider to the front', async () => {
      const service = new AiService([
        createProvider('Groq', {
          chatComplete: () => Promise.resolve(completion('groq')),
        }),
        createProvider('OpenRouter', {
          chatComplete: () => Promise.resolve(completion('fallback')),
        }),
      ]);

      await expect(
        service.chatComplete({
          messages: MESSAGES,
          preferredProvider: 'OpenRouter',
        }),
      ).resolves.toMatchObject({
        provider: 'OpenRouter',
        fallbackCount: 0,
      });
    });

    it('passes the task to the provider and reports the model it uses', async () => {
      const chatComplete = jest.fn().mockResolvedValue(completion('hecho'));
      const service = new AiService([
        createProvider('Groq', {
          chatComplete,
          modelForTask: (task?: string) => `modelo-de-${task ?? 'default'}`,
        }),
      ]);

      await expect(
        service.chatComplete({ messages: MESSAGES, task: 'VIEW_SUGGESTIONS' }),
      ).resolves.toMatchObject({
        model: 'modelo-de-VIEW_SUGGESTIONS',
        fallbackCount: 0,
      });
      expect(chatComplete).toHaveBeenCalledWith({
        messages: MESSAGES,
        tools: undefined,
        task: 'VIEW_SUGGESTIONS',
      });
    });

    it('retries the backup after a retryable failure', async () => {
      const service = new AiService([
        createProvider('Groq', {
          chatComplete: () => Promise.reject(providerError(RETRYABLE_STATUS)),
        }),
        createProvider('OpenRouter', {
          chatComplete: () => Promise.resolve(completion('segundo')),
        }),
      ]);

      await expect(
        service.chatComplete({ messages: MESSAGES }),
      ).resolves.toMatchObject({
        provider: 'OpenRouter',
        content: 'segundo',
        fallbackCount: 1,
      });
    });

    it('rethrows a non-retryable failure', async () => {
      const failure = providerError(NON_RETRYABLE_STATUS);
      const service = new AiService([
        createProvider('Groq', {
          chatComplete: () => Promise.reject(failure),
        }),
      ]);

      await expect(service.chatComplete({ messages: MESSAGES })).rejects.toBe(
        failure,
      );
    });

    it('reports an unknown error when no provider can complete', async () => {
      const service = new AiService([createProvider('Groq')]);

      await expect(
        service.chatComplete({ messages: MESSAGES }),
      ).rejects.toThrow(
        'Todos los proveedores de IA fallaron. Último error: Unknown error',
      );
    });

    it('retries when a provider rejects with a retryable plain object', async () => {
      const service = new AiService([
        createProvider('Groq', {
          chatComplete: () => Promise.reject({ status: 503 }),
        }),
        createProvider('OpenRouter', {
          chatComplete: () => Promise.resolve(completion('segundo')),
        }),
      ]);

      await expect(
        service.chatComplete({ messages: MESSAGES }),
      ).resolves.toMatchObject({
        provider: 'OpenRouter',
        fallbackCount: 1,
      });
    });

    it('reports an unknown error when the last failure is not an Error', async () => {
      const service = new AiService([
        createProvider('Groq', {
          chatComplete: () => Promise.reject({ status: 503 }),
        }),
      ]);

      await expect(
        service.chatComplete({ messages: MESSAGES }),
      ).rejects.toThrow(
        'Todos los proveedores de IA fallaron. Último error: Unknown error',
      );
    });

    it('sanitizes provider secrets in the fallback log and final error', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const service = new AiService([
        createProvider('Groq', {
          chatComplete: () =>
            Promise.reject(
              Object.assign(
                new Error('429 Authorization: Bearer gsk_live_secret123'),
                { status: 429 },
              ),
            ),
        }),
      ]);

      await expect(
        service.chatComplete({ messages: MESSAGES }),
      ).rejects.toThrow('authorization=[redacted]');
      const logLine = warn.mock.calls
        .map(([line]) => (typeof line === 'string' ? line : ''))
        .find((line) => line.startsWith('AI provider failure '));
      expect(logLine).toBeDefined();
      expect(logLine).not.toContain('gsk_live_secret123');
    });
  });

  describe('complete', () => {
    it('returns the neutral completion without provider metadata', async () => {
      const service = new AiService([
        createProvider('Groq', {
          chatComplete: () => Promise.resolve(completion('neutral')),
        }),
      ]);

      await expect(service.complete(MESSAGES)).resolves.toEqual({
        content: 'neutral',
        provider: 'Groq',
        model: 'Groq-model',
      });
    });
  });

  describe('chatStream', () => {
    it('falls back to a single chunk when no provider streams', async () => {
      const service = new AiService([
        createProvider('Groq', {
          chatComplete: () => Promise.resolve(completion('completo')),
        }),
      ]);
      const chunks: string[] = [];

      await expect(
        service.chatStream({
          messages: MESSAGES,
          onContent: (chunk) => chunks.push(chunk),
        }),
      ).resolves.toMatchObject({
        content: 'completo',
        provider: 'Groq',
        fallbackCount: 0,
      });
      expect(chunks).toEqual(['completo']);
    });

    it('streams chunks and returns the provider metadata', async () => {
      const service = new AiService([
        createProvider('Groq', {
          chatStream: ({ onContent }) => {
            onContent('Hola');
            onContent(' mundo');
            return Promise.resolve(completion('Hola mundo'));
          },
        }),
      ]);
      const chunks: string[] = [];

      await expect(
        service.chatStream({
          messages: MESSAGES,
          onContent: (chunk) => chunks.push(chunk),
        }),
      ).resolves.toMatchObject({
        content: 'Hola mundo',
        provider: 'Groq',
        model: 'Groq-model',
        fallbackCount: 0,
      });
      expect(chunks).toEqual(['Hola', ' mundo']);
    });

    it('resets the client and falls back after a retryable partial failure', async () => {
      const service = new AiService([
        createProvider('Groq', {
          chatStream: ({ onContent }) => {
            onContent('parcial');
            return Promise.reject(providerError(RETRYABLE_STATUS));
          },
        }),
        createProvider('OpenRouter', {
          chatStream: ({ onContent }) => {
            onContent('segundo');
            return Promise.resolve(completion('segundo'));
          },
        }),
      ]);
      const chunks: string[] = [];
      const resets: boolean[] = [];

      await expect(
        service.chatStream({
          messages: MESSAGES,
          onContent: (chunk) => chunks.push(chunk),
          onReset: () => resets.push(true),
        }),
      ).resolves.toMatchObject({
        content: 'segundo',
        provider: 'OpenRouter',
        fallbackCount: 1,
      });
      expect(chunks).toEqual(['parcial', 'segundo']);
      expect(resets).toEqual([true]);
    });

    it('rethrows a non-retryable stream failure', async () => {
      const failure = providerError(NON_RETRYABLE_STATUS);
      const service = new AiService([
        createProvider('Groq', {
          chatStream: () => Promise.reject(failure),
        }),
      ]);

      await expect(
        service.chatStream({
          messages: MESSAGES,
          onContent: () => undefined,
        }),
      ).rejects.toBe(failure);
    });
  });
});
