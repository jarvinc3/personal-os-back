import type { AiConversationMessage } from '@personal-os/contracts';
import { isJsonObject } from './ai-capability-definition';

/**
 * Herramienta incorporada del chat general: el agente pide las escrituras de un
 * módulo activo. Su concesión dura el resto de la conversación (decisión del
 * owner, 9 dic 2026), así que el mensaje siguiente no gasta una de las cuatro
 * rondas del turno en volver a pedirla.
 */
export const REQUEST_WRITE_TOOLS_ID = 'request_write_tools';

/** Módulo del resultado, solo si la concesión se hizo. */
function grantedModuleSlug(content: string): string | null {
  // Se guardó con `JSON.stringify`: un contenido que no sea JSON es historial
  // corrupto y falla el turno en vez de conceder de menos en silencio.
  const storedResult: unknown = JSON.parse(content);
  if (!isJsonObject(storedResult) || storedResult.ok !== true) {
    return null;
  }
  const { moduleSlug } = storedResult;
  if (typeof moduleSlug !== 'string' || !moduleSlug.trim()) {
    return null;
  }
  return moduleSlug.trim();
}

/**
 * Módulos cuyas escrituras ya se concedieron en esta conversación. Se leen de
 * los resultados guardados de `request_write_tools`, no de una columna nueva: una
 * negativa del módulo no concede nada y el historial de la conversación completa
 * cuenta, así que una concesión de hace muchos mensajes sigue vigente.
 */
export function grantedWriteModuleSlugs(
  messages: readonly AiConversationMessage[],
): string[] {
  const moduleSlugs = new Set<string>();
  for (const message of messages) {
    if (message.role !== 'tool' || message.name !== REQUEST_WRITE_TOOLS_ID) {
      continue;
    }
    const moduleSlug = grantedModuleSlug(message.content);
    if (moduleSlug) {
      moduleSlugs.add(moduleSlug);
    }
  }
  return [...moduleSlugs];
}
