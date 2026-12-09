import type { JsonObject } from './primitives';

export const AI_CONVERSATION_INFERENCE = Symbol.for(
  'personal-os.contracts.ai-conversation-inference',
);

export type AiToolCall = {
  id: string;
  name: string;
  arguments: JsonObject;
};

export interface AiConversationMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  name?: string;
  toolCallId?: string;
  toolCalls?: readonly AiToolCall[];
}

export interface AiToolSpec {
  name: string;
  description: string;
  parameters: JsonObject;
  moduleSlug: string;
  effect: 'READ' | 'WRITE';
  actionPolicy?: AiActionPolicy;
}

export type AiActionPolicy = 'AUTO_ALLOWED' | 'CONFIRM_REQUIRED' | 'FORBIDDEN';

export const AI_ACTION_POLICY_VERSION = 'ai-10-v1';

export interface AiConversationCompletion {
  content: string;
  toolCalls: readonly AiToolCall[];
  provider: string;
  model: string;
}

/** Tareas que el chat registra en `ai_inferences`. */
export const AI_CONVERSATION_INFERENCE_TASK = {
  CHAT: 'AI_CHAT',
  SUMMARY: 'AI_CHAT_SUMMARY',
} as const;

export type AiConversationInferenceTask =
  (typeof AI_CONVERSATION_INFERENCE_TASK)[keyof typeof AI_CONVERSATION_INFERENCE_TASK];

/**
 * Datos con los que se mide una llamada al modelo del chat. `turnKey` y
 * `callKey` identifican la llamada: repetir la misma pareja no vuelve a
 * registrar ni a cobrar el turno.
 */
export type AiConversationInferenceContext = {
  userId: string;
  conversationId: string;
  turnKey: string;
  callKey: string;
  task: AiConversationInferenceTask;
};

export interface AiConversationCompleteRequest {
  messages: readonly AiConversationMessage[];
  tools?: readonly AiToolSpec[];
  /** Proveedor que el dueño de la cuenta eligió en sus ajustes. */
  preferredProvider?: string | null;
  /** Falta cuando la llamada no se cobra a un turno, como en las pruebas. */
  inference?: AiConversationInferenceContext;
}

export interface AiConversationStreamRequest {
  messages: readonly AiConversationMessage[];
  tools?: readonly AiToolSpec[];
  /** Proveedor que el dueño de la cuenta eligió en sus ajustes. */
  preferredProvider?: string | null;
  signal?: AbortSignal;
  onContent: (chunk: string) => void;
  /** El proveedor anterior falló después de emitir texto; limpia lo mostrado. */
  onReset?: () => void;
  /** Falta cuando la llamada no se cobra a un turno, como en las pruebas. */
  inference?: AiConversationInferenceContext;
}

export interface AiConversationInferencePort {
  complete(
    request: AiConversationCompleteRequest,
  ): Promise<AiConversationCompletion>;
  stream?(
    request: AiConversationStreamRequest,
  ): Promise<AiConversationCompletion>;
  summarize(
    messages: readonly AiConversationMessage[],
    inference?: AiConversationInferenceContext,
  ): Promise<string>;
}
