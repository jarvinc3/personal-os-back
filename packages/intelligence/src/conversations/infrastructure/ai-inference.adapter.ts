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
import {
  AI_CHAT_INFERENCE_ERROR,
  AiChatInferenceService,
} from '../../inference/application/ai-chat-inference.service';
import { AiService } from '../../inference/application/ai.service';
import type {
  AiToolDefinition,
  ChatCompletionResult,
  ChatMessage,
} from '../../shared/ai.types';
import { toProviderToolDefinitions } from '../../shared/provider-tool-codec';

type ProviderCompletion = ChatCompletionResult & {
  provider: string;
  model: string;
  fallbackCount: number;
};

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
  return tools ? toProviderToolDefinitions(tools) : undefined;
}

function toAgentCompletion(
  completion: ProviderCompletion,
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
 * Adapta el pool de proveedores al puerto del agente y mide cada llamada: el
 * freno diario corta antes de gastar y la telemetría guarda lo que el proveedor
 * informó, nunca un costo inventado.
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
    try {
      const completion = await this.measureCall({
        context: inference,
        call: () =>
          this.inference.chatComplete({
            messages: messages as ChatMessage[],
            task: inference?.task,
            preferredProvider,
            tools: toProviderTools(tools),
          }),
      });
      return toAgentCompletion(completion);
    } catch (error) {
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
    try {
      const completion = await this.measureCall({
        context: inference,
        signal,
        call: () =>
          this.inference.chatStream({
            messages: messages as ChatMessage[],
            task: inference?.task,
            tools: toProviderTools(tools),
            preferredProvider,
            signal,
            onContent,
            onReset,
          }),
      });
      return toAgentCompletion(completion);
    } catch (error) {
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

  /**
   * Mide una llamada al modelo: registra el uso si termina y deja el intento
   * sin costo si falla. El freno se consulta antes, en cada método público.
   */
  private async measureCall({
    context,
    signal,
    call,
  }: {
    context?: AiConversationInferenceContext;
    signal?: AbortSignal;
    call: () => Promise<ProviderCompletion>;
  }): Promise<ProviderCompletion> {
    const startedAt = Date.now();
    try {
      const completion = await call();
      await this.chatInference.recordSuccess({
        context,
        provider: completion.provider,
        model: completion.model,
        usage: completion.usage,
        fallbackCount: completion.fallbackCount,
        latencyMs: Date.now() - startedAt,
      });
      return completion;
    } catch (error) {
      await this.chatInference.recordFailure({
        context,
        errorCode: signal?.aborted
          ? AI_CHAT_INFERENCE_ERROR.CLIENT_ABORTED
          : AI_CHAT_INFERENCE_ERROR.PROVIDER_FAILURE,
        latencyMs: Date.now() - startedAt,
      });
      throw error;
    }
  }
}
