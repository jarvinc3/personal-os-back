import { Groq } from 'groq-sdk';
import { taskModelResolver, type AiTaskModels } from '../inference/ai-models';
import {
  parseToolCallArguments,
  toolsToOpenAiFormat,
} from '../shared/provider-tool-codec';
import type {
  AIService,
  ChatCompleteInput,
  ChatCompletionResult,
  ChatStreamInput,
  ToolCallRequest,
} from '../shared/ai.types';
import { mapMessagesToOpenAi } from '../shared/map-messages-to-openai';
import { StreamedToolCallAccumulator } from '../shared/streamed-tool-call-accumulator';

export type GroqProviderOptions = {
  apiKey: string;
  models: AiTaskModels;
};

export function createGroqProvider({
  apiKey,
  models,
}: GroqProviderOptions): AIService {
  const groq = new Groq({ apiKey });
  const modelForTask = taskModelResolver({ provider: 'groq', models });

  return {
    name: 'Groq',
    modelForTask,
    async chatComplete({
      messages,
      tools,
      task,
    }: ChatCompleteInput): Promise<ChatCompletionResult> {
      const response = await groq.chat.completions.create({
        messages: mapMessagesToOpenAi(messages),
        model: modelForTask(task),
        temperature: 0.6,
        max_completion_tokens: 4096,
        tools: tools?.length ? toolsToOpenAiFormat(tools) : undefined,
        tool_choice: tools?.length ? 'auto' : undefined,
      });

      const choice = response.choices[0]?.message;
      const toolCalls: ToolCallRequest[] =
        choice?.tool_calls?.map((tc) => ({
          id: tc.id,
          name: tc.function.name,
          arguments: parseToolCallArguments(tc.function.arguments),
        })) ?? [];

      return {
        content: choice?.content ?? '',
        toolCalls,
        usage: response.usage
          ? {
              inputTokens: response.usage.prompt_tokens,
              outputTokens: response.usage.completion_tokens,
            }
          : undefined,
      };
    },
    async chatStream({
      messages,
      tools,
      task,
      signal,
      onContent,
    }: ChatStreamInput): Promise<ChatCompletionResult> {
      const stream = await groq.chat.completions.create(
        {
          messages: mapMessagesToOpenAi(messages),
          model: modelForTask(task),
          temperature: 0.6,
          max_completion_tokens: 4096,
          tools: tools?.length ? toolsToOpenAiFormat(tools) : undefined,
          tool_choice: tools?.length ? 'auto' : undefined,
          stream: true,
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
        if (delta?.tool_calls?.length) {
          toolCalls.add(delta.tool_calls);
        }
        // El último fragmento trae el uso real; sin él no se inventa un costo.
        if (chunk.x_groq?.usage) {
          usage = {
            inputTokens: chunk.x_groq.usage.prompt_tokens,
            outputTokens: chunk.x_groq.usage.completion_tokens,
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
