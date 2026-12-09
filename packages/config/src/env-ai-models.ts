import { z } from 'zod';
import { DEFAULT_AI_MODEL } from './ai-models';
import { defaultedModelId } from './env-helpers';

/**
 * Modelo de cada tarea, uno por proveedor. El round robin sigue eligiendo el
 * proveedor; la tarea decide el modelo dentro de él. Todas arrancan con el par
 * de siempre, así que sin configurar nada el comportamiento no cambia. El par
 * por defecto cubre las tareas sin modelo propio, como las de Finance.
 */
export const aiModelEnvFields = {
  AI_MODEL_GROQ_CHAT: defaultedModelId(
    'AI_MODEL_GROQ_CHAT',
    DEFAULT_AI_MODEL.groq,
  ),
  AI_MODEL_OPENROUTER_CHAT: defaultedModelId(
    'AI_MODEL_OPENROUTER_CHAT',
    DEFAULT_AI_MODEL.openRouter,
  ),
  AI_MODEL_GROQ_CHAT_SUMMARY: defaultedModelId(
    'AI_MODEL_GROQ_CHAT_SUMMARY',
    DEFAULT_AI_MODEL.groq,
  ),
  AI_MODEL_OPENROUTER_CHAT_SUMMARY: defaultedModelId(
    'AI_MODEL_OPENROUTER_CHAT_SUMMARY',
    DEFAULT_AI_MODEL.openRouter,
  ),
  AI_MODEL_GROQ_VIEW_SUGGESTIONS: defaultedModelId(
    'AI_MODEL_GROQ_VIEW_SUGGESTIONS',
    DEFAULT_AI_MODEL.groq,
  ),
  AI_MODEL_OPENROUTER_VIEW_SUGGESTIONS: defaultedModelId(
    'AI_MODEL_OPENROUTER_VIEW_SUGGESTIONS',
    DEFAULT_AI_MODEL.openRouter,
  ),
  AI_MODEL_GROQ_PROACTIVE_SUGGESTION: defaultedModelId(
    'AI_MODEL_GROQ_PROACTIVE_SUGGESTION',
    DEFAULT_AI_MODEL.groq,
  ),
  AI_MODEL_OPENROUTER_PROACTIVE_SUGGESTION: defaultedModelId(
    'AI_MODEL_OPENROUTER_PROACTIVE_SUGGESTION',
    DEFAULT_AI_MODEL.openRouter,
  ),
  AI_MODEL_GROQ_EMAIL_CLASSIFICATION: defaultedModelId(
    'AI_MODEL_GROQ_EMAIL_CLASSIFICATION',
    DEFAULT_AI_MODEL.groq,
  ),
  AI_MODEL_OPENROUTER_EMAIL_CLASSIFICATION: defaultedModelId(
    'AI_MODEL_OPENROUTER_EMAIL_CLASSIFICATION',
    DEFAULT_AI_MODEL.openRouter,
  ),
  AI_MODEL_GROQ_DEFAULT: defaultedModelId(
    'AI_MODEL_GROQ_DEFAULT',
    DEFAULT_AI_MODEL.groq,
  ),
  AI_MODEL_OPENROUTER_DEFAULT: defaultedModelId(
    'AI_MODEL_OPENROUTER_DEFAULT',
    DEFAULT_AI_MODEL.openRouter,
  ),
} satisfies Record<string, z.ZodType>;
