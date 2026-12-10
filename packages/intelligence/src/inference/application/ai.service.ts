import {
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  InferenceCompletion,
  InferenceMessage,
} from '@personal-os/contracts';
import { AI_PROVIDER } from '../../shared/ai-provider.token';
import type {
  AIService as AIProviderClient,
  AiToolDefinition,
  ChatCompletionResult,
  ChatMessage,
} from '../../shared/ai.types';
import { isRetryableProviderError } from '../../shared/is-retryable-provider-error';
import {
  buildProviderFailureLogDetails,
  providerFailureLogMessage,
  sanitizeProviderErrorMessage,
} from '../../shared/provider-failure';
import { AI_TASK } from '../ai-tasks';
import {
  AI_TASK_MODELS,
  otherProvider,
  primaryProviderForTask,
  providerIdFromName,
  providerLabel,
  providerOrderForTask,
  readAiTaskModels,
  type AiProviderId,
  type AiTaskModels,
} from '../ai-models';

type ChatStreamOptions = {
  messages: ChatMessage[];
  /** Tarea de IA: decide su modelo principal y su respaldo. */
  task?: string;
  tools?: AiToolDefinition[];
  preferredProvider?: string | null;
  signal?: AbortSignal;
  onContent: (chunk: string) => void;
  onReset?: () => void;
};

type ChatCompleteOptions = {
  messages: ChatMessage[];
  task?: string;
  tools?: AiToolDefinition[];
  preferredProvider?: string | null;
};

type ProviderCompletion = ChatCompletionResult & {
  provider: string;
  model: string;
  fallbackCount: number;
};

@Injectable()
export class AiService implements OnModuleInit {
  private readonly logger = new Logger(AiService.name);

  constructor(
    @Inject(AI_PROVIDER)
    private readonly providers: AIProviderClient[],
    @Optional()
    @Inject(AI_TASK_MODELS)
    private readonly taskModels: AiTaskModels = readAiTaskModels(
      () => undefined,
    ),
  ) {}

  onModuleInit(): void {
    if (this.providers.length === 0) {
      if (process.env.NODE_ENV === 'test') {
        this.logger.warn('AI providers skipped in test mode');
        return;
      }

      throw new Error(
        'No AI providers configured. Set at least one of: GROQ_API_KEY, OPENROUTER_API_KEY.',
      );
    }

    this.warnMissingPrimaryProviders();
    this.logger.log(
      `AI pool ready (${this.providers.length}): ${this.providers.map((p) => p.name).join(', ')}`,
    );
  }

  async complete(
    messages: readonly InferenceMessage[],
  ): Promise<InferenceCompletion> {
    const { content, provider, model } = await this.chatComplete({
      messages: [...messages],
    });
    return { content, provider, model };
  }

  async chatComplete({
    messages,
    task,
    preferredProvider,
    tools,
  }: ChatCompleteOptions): Promise<ProviderCompletion> {
    if (this.providers.length === 0) {
      throw new ServiceUnavailableException(
        'No hay proveedores de IA disponibles',
      );
    }

    const ordered = this.orderedProviders(task, preferredProvider);
    const primary = this.providerOrder(task, preferredProvider)[0];
    const capableProviderCount = ordered.filter((provider) =>
      Boolean(provider.chatComplete),
    ).length;
    let attempts = 0;
    let lastError: unknown;
    let usedFallback = false;

    for (const provider of ordered) {
      if (providerIdFromName(provider.name) !== primary) {
        usedFallback = true;
      }
      if (!provider.chatComplete) {
        continue;
      }
      attempts += 1;
      try {
        this.logger.debug(`Trying AI provider (complete): ${provider.name}`);
        const completion = await provider.chatComplete({
          messages,
          tools,
          task,
        });
        return {
          ...completion,
          provider: provider.name,
          model: provider.modelForTask(task),
          fallbackCount: usedFallback ? 1 : 0,
        };
      } catch (error) {
        lastError = error;
        const retryable = isRetryableProviderError(error);
        this.logProviderFailure({
          error,
          provider,
          model: provider.modelForTask(task),
          retryable,
          fallback: retryable && attempts < capableProviderCount,
        });
        if (!retryable) {
          throw error;
        }
      }
    }

    throw this.allProvidersFailed(lastError);
  }

  /**
   * Transmite la respuesta del proveedor. Si un proveedor falla después de
   * emitir texto, el cliente recibe un reset antes de probar el siguiente.
   */
  async chatStream({
    messages,
    task,
    tools,
    preferredProvider,
    signal,
    onContent,
    onReset,
  }: ChatStreamOptions): Promise<ProviderCompletion> {
    if (this.providers.length === 0) {
      throw new ServiceUnavailableException(
        'No hay proveedores de IA disponibles',
      );
    }

    const ordered = this.orderedProviders(task, preferredProvider);
    const capableProviders = ordered.filter((provider) =>
      Boolean(provider.chatStream),
    );
    if (capableProviders.length === 0) {
      return this.streamViaComplete({
        messages,
        task,
        tools,
        preferredProvider,
        onContent,
      });
    }

    const primary = this.providerOrder(task, preferredProvider)[0];
    let attempts = 0;
    let lastError: unknown;
    let usedFallback = false;
    for (const provider of capableProviders) {
      if (providerIdFromName(provider.name) !== primary) {
        usedFallback = true;
      }
      attempts += 1;
      let emitted = false;
      try {
        this.logger.debug(`Trying AI provider (stream): ${provider.name}`);
        const completion = await provider.chatStream!({
          messages,
          tools,
          task,
          signal,
          onContent: (chunk) => {
            emitted = true;
            onContent(chunk);
          },
        });
        return {
          ...completion,
          provider: provider.name,
          model: provider.modelForTask(task),
          fallbackCount: usedFallback ? 1 : 0,
        };
      } catch (error) {
        if (signal?.aborted) {
          throw error;
        }
        if (emitted) {
          onReset?.();
        }
        lastError = error;
        const retryable = isRetryableProviderError(error);
        this.logProviderFailure({
          error,
          provider,
          model: provider.modelForTask(task),
          retryable,
          fallback: retryable && attempts < capableProviders.length,
        });
        if (!retryable) {
          throw error;
        }
      }
    }

    throw this.allProvidersFailed(lastError);
  }

  private async streamViaComplete({
    messages,
    task,
    tools,
    preferredProvider,
    onContent,
  }: Pick<
    ChatStreamOptions,
    'messages' | 'task' | 'tools' | 'preferredProvider' | 'onContent'
  >): Promise<ProviderCompletion> {
    const completion = await this.chatComplete({
      messages: [...messages],
      task,
      preferredProvider,
      tools,
    });
    if (completion.content) {
      onContent(completion.content);
    }
    return completion;
  }

  /**
   * Avisa al arrancar cuando el principal de una tarea no tiene clave: esa
   * tarea empieza en el respaldo y el dueño debe saberlo.
   */
  private warnMissingPrimaryProviders(): void {
    const available = this.availableProviders();
    for (const task of [undefined, ...Object.values(AI_TASK)]) {
      const primary = primaryProviderForTask({ task, models: this.taskModels });
      if (available.has(primary)) {
        continue;
      }
      this.logger.warn(
        `AI task ${task ?? 'DEFAULT'} primary provider ${providerLabel(primary)} is not configured: using ${providerLabel(otherProvider(primary))}`,
      );
    }
  }

  private providerOrder(
    task?: string,
    preferredProvider?: string | null,
  ): readonly [AiProviderId, AiProviderId] {
    return providerOrderForTask({
      task,
      models: this.taskModels,
      preferredProvider,
      availableProviders: this.availableProviders(),
    });
  }

  private orderedProviders(
    task?: string,
    preferredProvider?: string | null,
  ): AIProviderClient[] {
    const order = this.providerOrder(task, preferredProvider);
    const byId = this.providersById();
    return order
      .map((providerId) => byId.get(providerId))
      .filter((provider): provider is AIProviderClient => Boolean(provider));
  }

  private availableProviders(): Set<AiProviderId> {
    const ids = this.providers
      .map((provider) => providerIdFromName(provider.name))
      .filter((providerId): providerId is AiProviderId => providerId !== null);
    return new Set(ids);
  }

  private providersById(): Map<AiProviderId, AIProviderClient> {
    const byId = new Map<AiProviderId, AIProviderClient>();
    for (const provider of this.providers) {
      const providerId = providerIdFromName(provider.name);
      if (providerId) {
        byId.set(providerId, provider);
      }
    }
    return byId;
  }

  private logProviderFailure({
    error,
    provider,
    model,
    retryable,
    fallback,
  }: {
    error: unknown;
    provider: AIProviderClient;
    model: string;
    retryable: boolean;
    fallback: boolean;
  }): void {
    const failure = buildProviderFailureLogDetails({
      error,
      provider: provider.name,
      model,
      retryable,
      fallback,
    });
    this.logger.warn(providerFailureLogMessage(failure));
  }

  private allProvidersFailed(lastError: unknown): ServiceUnavailableException {
    const message =
      lastError instanceof Error
        ? (sanitizeProviderErrorMessage(lastError) ?? 'Unknown error')
        : 'Unknown error';
    return new ServiceUnavailableException(
      `Todos los proveedores de IA fallaron. Último error: ${message}`,
    );
  }
}
