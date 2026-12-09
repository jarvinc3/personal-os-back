import { AI_CONVERSATION_INFERENCE_TASK } from '@personal-os/contracts';

/**
 * Nombre con el que cada tarea de IA queda en `ai_inferences` y clave de su
 * modelo en `AI_MODEL_<PROVEEDOR>_<TAREA>`. Una tarea que no está aquí, como
 * las de Finance, usa el par de modelos por defecto.
 */
export const AI_TASK = {
  CHAT: AI_CONVERSATION_INFERENCE_TASK.CHAT,
  CHAT_SUMMARY: AI_CONVERSATION_INFERENCE_TASK.SUMMARY,
  VIEW_SUGGESTIONS: 'VIEW_SUGGESTIONS',
  PROACTIVE_SUGGESTION: 'PROACTIVE_SUGGESTION',
  EMAIL_CLASSIFICATION: 'EMAIL_CLASSIFICATION',
} as const;
