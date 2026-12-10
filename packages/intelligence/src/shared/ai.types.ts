import type { InferenceMessage } from '@personal-os/contracts';

export type ToolCallRequest = {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
};

export type ChatCompletionResult = {
  content: string;
  toolCalls: ToolCallRequest[];
  usage?: { inputTokens?: number; outputTokens?: number };
};

export interface ChatMessage extends InferenceMessage {
  toolCallId?: string;
  name?: string;
  toolCalls?: ToolCallRequest[];
}

export interface AiToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  mutating: boolean;
  targetModule: string;
}

export type ChatStreamInput = ChatCompleteInput & {
  signal?: AbortSignal;
  onContent: (chunk: string) => void;
};

export type ChatCompleteInput = {
  messages: ChatMessage[];
  tools?: AiToolDefinition[];
  /** Tarea de IA: decide qué modelo del proveedor se usa. */
  task?: string;
};

export interface AIService {
  name: string;
  /**
   * Modelo que esta tarea usa en este proveedor. La tarea elige su proveedor
   * principal y este solo se usa como respaldo cuando el principal falla.
   */
  modelForTask: (task?: string) => string;
  chatComplete?: (input: ChatCompleteInput) => Promise<ChatCompletionResult>;
  chatStream?: (input: ChatStreamInput) => Promise<ChatCompletionResult>;
}
