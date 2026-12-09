import { OpenRouter } from '@openrouter/sdk';
import { taskModelResolver, type AiTaskModels } from '../inference/ai-models';
import type {
  AIService,
  ChatCompleteInput,
  ChatCompletionResult,
  ChatStreamInput,
  ToolCallRequest,
} from '../shared/ai.types';
import { mapMessagesToOpenRouter } from '../shared/map-messages-to-openrouter';
import {
  parseToolCallArguments,
  toolsToOpenAiFormat,
} from '../shared/provider-tool-codec';
import { StreamedToolCallAccumulator } from '../shared/streamed-tool-call-accumulator';

/**
 * Sin un límite explícito OpenRouter reserva el máximo del modelo (131072
 * tokens) y rechaza la llamada con 402 cuando el saldo no lo cubre, aunque el
 * uso real sea mínimo. El mismo valor que usa Groq mantiene el respaldo útil.
 */
const OPENROUTER_MAX_TOKENS = 4096;

export type OpenRouterProviderOptions = {
  apiKey: string;
  models: AiTaskModels;
};

/** Uso que informó el SDK en una respuesta sin streaming. */
function responseUsage(response: unknown): ChatCompletionResult['usage'] {
  const usage = (
    response as {
      usage?: { promptTokens?: number; completionTokens?: number };
    }
  ).usage;
  if (!usage) {
    return undefined;
  }
  return {
    inputTokens: usage.promptTokens,
    outputTokens: usage.completionTokens,
  };
}

export function createOpenRouterProvider({
  apiKey,
  models,
}: OpenRouterProviderOptions): AIService {
  const openrouter = new OpenRouter({ apiKey });
  const modelForTask = taskModelResolver({ provider: 'openRouter', models });

  return {
    name: 'OpenRouter',
    modelForTask,
    async chatComplete({
      messages,
      tools,
      task,
    }: ChatCompleteInput): Promise<ChatCompletionResult> {
      const response = await openrouter.chat.send({
        chatRequest: {
          model: modelForTask(task),
          messages: mapMessagesToOpenRouter(messages),
          stream: false,
          tools: tools?.length ? toolsToOpenAiFormat(tools) : undefined,
          toolChoice: tools?.length ? 'auto' : undefined,
          maxTokens: OPENROUTER_MAX_TOKENS,
        },
      });

      const choice = response.choices[0]?.message as {
        content?: string | null;
        toolCalls?: Array<{
          id: string;
          function: { name: string; arguments: string };
        }>;
        tool_calls?: Array<{
          id: string;
          function: { name: string; arguments: string };
        }>;
      };

      const rawToolCalls = choice?.toolCalls ?? choice?.tool_calls ?? [];
      const toolCalls: ToolCallRequest[] = rawToolCalls.map((tc) => ({
        id: tc.id,
        name: tc.function.name,
        arguments: parseToolCallArguments(tc.function.arguments),
      }));

      return {
        content: choice?.content ?? '',
        toolCalls,
        usage: responseUsage(response),
      };
    },
    async chatStream({
      messages,
      tools,
      task,
      signal,
      onContent,
    }: ChatStreamInput): Promise<ChatCompletionResult> {
      const stream = await openrouter.chat.send(
        {
          chatRequest: {
            model: modelForTask(task),
            messages: mapMessagesToOpenRouter(messages),
            stream: true,
            tools: tools?.length ? toolsToOpenAiFormat(tools) : undefined,
            toolChoice: tools?.length ? 'auto' : undefined,
            maxTokens: OPENROUTER_MAX_TOKENS,
          },
        },
        { signal },
      );

      let content = '';
      let usage: ChatCompletionResult['usage'];
      const toolCalls = new StreamedToolCallAccumulator();
      for await (const chunk of stream) {
        const delta = chunk.choices[0]?.delta;
        if (delta?.content) {
          content += delta.content;
          onContent(delta.content);
        }
        if (delta?.toolCalls?.length) {
          toolCalls.add(delta.toolCalls);
        }
        // OpenRouter envía el uso completo en el último fragmento del stream.
        const chunkUsage = (
          chunk as {
            usage?: { promptTokens?: number; completionTokens?: number };
          }
        ).usage;
        if (chunkUsage) {
          usage = {
            inputTokens: chunkUsage.promptTokens,
            outputTokens: chunkUsage.completionTokens,
          };
        }
      }

      return {
        content,
        toolCalls: toolCalls.finish(),
        ...(usage ? { usage } : {}),
      };
    },
  };
}
