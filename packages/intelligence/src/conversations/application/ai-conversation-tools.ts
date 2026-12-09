import type {
  AiCapabilityDescriptor,
  AiToolCall,
} from '@personal-os/contracts';

type AiCapabilityEffect = AiCapabilityDescriptor['effect'];
import {
  toolCallEffect,
  toolCallLabel,
} from '../../capabilities/ai-tool-labels';
import { AI_QUESTION_TOOL_ID } from './ai-question-rules';

/** Llamada publicada al cliente: sin argumentos ni resultados crudos. */
export type RedactedToolCallView = {
  callId: string;
  capabilityId: string;
  effect: AiCapabilityEffect;
  label: string;
  ok: boolean;
  actionId?: string;
};

export type StoredToolResult = { ok: boolean; actionId?: string };

type StoredToolMessage = {
  role: string;
  content: string;
  toolCallId?: string;
};

type StoredConversationMessage = StoredToolMessage & {
  toolCalls?: readonly AiToolCall[];
};

/**
 * El resultado de una herramienta se guarda como el JSON que vio el modelo. Un
 * contenido ilegible se lee como llamada fallida: el historial no inventa un
 * éxito ni expone el texto crudo.
 */
function readToolResult(content: string): StoredToolResult {
  try {
    const parsed = JSON.parse(content) as {
      ok?: unknown;
      action?: { id?: unknown };
    };
    const actionId =
      typeof parsed.action?.id === 'string' ? parsed.action.id : undefined;
    return { ok: parsed.ok === true, ...(actionId ? { actionId } : {}) };
  } catch {
    return { ok: false };
  }
}

/** Resultado de cada llamada guardada, por `callId`. */
export function toolResultsByCallId(
  messages: readonly StoredToolMessage[],
): Map<string, StoredToolResult> {
  const results = new Map<string, StoredToolResult>();
  for (const message of messages) {
    if (message.role !== 'tool' || !message.toolCallId) {
      continue;
    }
    results.set(message.toolCallId, readToolResult(message.content));
  }
  return results;
}

/** Publica una llamada con su etiqueta y su resultado, sin datos crudos. */
export function redactedToolCalls({
  calls,
  results,
}: {
  calls: readonly AiToolCall[];
  results: ReadonlyMap<string, StoredToolResult>;
}): RedactedToolCallView[] {
  // La pregunta viaja en su propio `question`; no es una consulta de datos.
  return calls
    .filter((call) => call.name !== AI_QUESTION_TOOL_ID)
    .map((call) => {
      const toolResult = results.get(call.id) ?? { ok: false };
      return {
        callId: call.id,
        capabilityId: call.name,
        effect: toolCallEffect(call.name),
        label: toolCallLabel({
          capabilityId: call.name,
          arguments: call.arguments,
          ok: toolResult.ok,
        }),
        ok: toolResult.ok,
        ...(toolResult.actionId ? { actionId: toolResult.actionId } : {}),
      };
    });
}

/**
 * Reparte las llamadas de un turno en el primer mensaje visible del asistente
 * que las sigue. El turno se guarda al cerrar, así que las llamadas y su
 * respuesta caen juntas; las de un turno sin respuesta no se muestran.
 */
export function toolCallsByAssistantMessage({
  messages,
  results,
}: {
  messages: readonly StoredConversationMessage[];
  results: ReadonlyMap<string, StoredToolResult>;
}): (RedactedToolCallView[] | null)[] {
  const groups: (RedactedToolCallView[] | null)[] = messages.map(() => null);
  messages.forEach((message, index) => {
    if (message.role !== 'assistant' || !message.toolCalls?.length) {
      return;
    }
    const target = messages.findIndex(
      (candidate, candidateIndex) =>
        candidateIndex >= index &&
        candidate.role === 'assistant' &&
        candidate.content.length > 0,
    );
    if (target === -1) {
      return;
    }
    groups[target] = [
      ...(groups[target] ?? []),
      ...redactedToolCalls({ calls: message.toolCalls, results }),
    ];
  });
  return groups;
}
