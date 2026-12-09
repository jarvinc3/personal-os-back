import type {
  AiConversationMessage,
  AiToolCall,
  JsonObject,
} from '@personal-os/contracts';
import type { AiService } from '../inference/application/ai.service';
import type { ChatMessage } from '../shared/ai.types';
import { toProviderToolDefinitions } from '../shared/provider-tool-codec';
import type {
  AiEvaluationCompletion,
  EvaluationInference,
} from './agent-evaluation-turn';

function toProviderMessages(
  messages: readonly AiConversationMessage[],
): ChatMessage[] {
  return messages.map((message) => ({
    role: message.role,
    content: message.content,
    ...(message.name ? { name: message.name } : {}),
    ...(message.toolCallId ? { toolCallId: message.toolCallId } : {}),
    ...(message.toolCalls?.length
      ? {
          toolCalls: message.toolCalls.map((toolCall) => ({
            id: toolCall.id,
            name: toolCall.name,
            arguments: { ...toolCall.arguments },
          })),
        }
      : {}),
  }));
}

function toCompletion({
  completion,
}: {
  completion: Awaited<ReturnType<AiService['chatComplete']>>;
}): AiEvaluationCompletion {
  const toolCalls: AiToolCall[] = completion.toolCalls.map((toolCall) => ({
    id: toolCall.id,
    name: toolCall.name,
    arguments: JSON.parse(JSON.stringify(toolCall.arguments)) as JsonObject,
  }));
  return {
    content: completion.content,
    toolCalls,
    provider: completion.provider,
    model: completion.model,
    ...(completion.usage ? { usage: completion.usage } : {}),
  };
}

/**
 * Envuelve el pool de proveedores del back con la misma llamada que usa el
 * chat, para que el modelo y la tarea de la evaluación sean los configurados.
 */
export function createAiServiceEvaluationInference({
  ai,
  task,
}: {
  ai: AiService;
  task: string;
}): EvaluationInference {
  return async ({ messages, tools }) =>
    toCompletion({
      completion: await ai.chatComplete({
        messages: toProviderMessages(messages),
        tools: toProviderToolDefinitions(tools),
        task,
      }),
    });
}
