import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type {
  AiConversationCompleteRequest,
  AiConversationCompletion,
  AiConversationInferenceContext,
  AiConversationInferencePort,
  AiConversationMessage,
  AiConversationStreamRequest,
  AiToolCall,
  AiToolSpec,
  JsonObject,
} from '@personal-os/contracts';
import { AiChatInferenceService } from '../../inference/application/ai-chat-inference.service';
import { AiService } from '../../inference/application/ai.service';
import type {
  AiToolDefinition,
  ChatCompletionResult,
  ChatMessage,
} from '../../shared/ai.types';

function toAgentToolCalls(
  calls: readonly { id: string; name: string; arguments: unknown }[],
): AiToolCall[] {
  return calls.map((call) => {
    if (
      !call.arguments ||
      typeof call.arguments !== 'object' ||
      Array.isArray(call.arguments)
    ) {
      throw new Error('AI provider returned invalid tool arguments');
    }
    return {
      id: call.id,
      name: call.name,
      arguments: JSON.parse(JSON.stringify(call.arguments)) as JsonObject,
    };
  });
}

function toProviderTools(
  tools?: readonly AiToolSpec[],
): AiToolDefinition[] | undefined {
  return tools?.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
    mutating: tool.effect === 'WRITE',
    targetModule: tool.moduleSlug,
  }));
}

function toAgentCompletion(
  completion: ChatCompletionResult & { provider: string; model: string },
): AiConversationCompletion {
  return {
    content: completion.content,
    toolCalls: toAgentToolCalls(completion.toolCalls),
    provider: completion.provider,
    model: completion.model,
  };
}

/**
 * Un fallo del proveedor no es un error interno del servidor: el turno se puede
 * reintentar más tarde y la web lo anuncia como `PROVIDER_UNAVAILABLE`. La
 * cancelación del cliente se propaga tal cual para no reportar un fallo ajeno
 * a la inferencia.
 */
function providerFailure(error: unknown, signal?: AbortSignal): Error {
  if (signal?.aborted && error instanceof Error) {
    return error;
  }
  return new ServiceUnavailableException('El proveedor de IA no respondió', {
    cause: error,
  });
}

/**
 * Adapta el pool de proveedores al puerto del agente y mide cada llamada antes
 * y después de pedirla: el freno diario corta antes de gastar y la telemetría
 * guarda lo que el proveedor informó, nunca un costo inventado.
 */
@Injectable()
export class AiInferenceAdapter implements AiConversationInferencePort {
  constructor(
    private readonly inference: AiService,
    private readonly chatInference: AiChatInferenceService,
  ) {}

  async complete({
    messages,
    tools,
    preferredProvider,
    inference,
  }: AiConversationCompleteRequest): Promise<AiConversationCompletion> {
    await this.chatInference.assertCanSpend();
    const startedAt = Date.now();
    try {
      const completion = await this.inference.chatComplete(
        messages as ChatMessage[],
        preferredProvider,
        toProviderTools(tools),
      );
      await this.recordSuccess({ context: inference, completion, startedAt });
      return toAgentCompletion(completion);
    } catch (error) {
      await this.recordFailure({ context: inference, startedAt });
      throw providerFailure(error);
    }
  }

  async stream({
    messages,
    tools,
    preferredProvider,
    signal,
    onContent,
    onReset,
    inference,
  }: AiConversationStreamRequest): Promise<AiConversationCompletion> {
    await this.chatInference.assertCanSpend();
    const startedAt = Date.now();
    try {
      const completion = await this.inference.chatStream({
        messages: messages as ChatMessage[],
        tools: toProviderTools(tools),
        preferredProvider,
        signal,
        onContent,
        onReset,
      });
      await this.recordSuccess({ context: inference, completion, startedAt });
      return toAgentCompletion(completion);
    } catch (error) {
      await this.recordFailure({
        context: inference,
        startedAt,
        errorCode: signal?.aborted ? 'CLIENT_ABORTED' : 'PROVIDER_FAILURE',
      });
      throw providerFailure(error, signal);
    }
  }

  async summarize(
    messages: readonly AiConversationMessage[],
    inference?: AiConversationInferenceContext,
  ): Promise<string> {
    const completion = await this.complete({
      messages: [
        {
          role: 'system',
          content:
            'Resume esta conversación para retomarla después. Conserva solo hechos, preferencias y tareas que el usuario aportó. No inventes. No conviertas el resumen en conocimiento global. Devuelve texto breve en español.',
        },
        ...messages,
      ],
      inference,
    });
    return completion.content.trim();
  }

  private async recordSuccess({
    context,
    completion,
    startedAt,
  }: {
    context?: AiConversationInferenceContext;
    completion: ChatCompletionResult & { provider: string; model: string };
    startedAt: number;
  }): Promise<void> {
    await this.chatInference.recordSuccess({
      context,
      provider: completion.provider,
      model: completion.model,
      usage: completion.usage,
      latencyMs: Date.now() - startedAt,
    });
  }

  private async recordFailure({
    context,
    startedAt,
    errorCode = 'PROVIDER_FAILURE',
  }: {
    context?: AiConversationInferenceContext;
    startedAt: number;
    errorCode?: string;
  }): Promise<void> {
    await this.chatInference.recordFailure({
      context,
      errorCode,
      latencyMs: Date.now() - startedAt,
    });
  }
}
