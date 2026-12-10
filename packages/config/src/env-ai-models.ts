import { z } from 'zod';
import { DEFAULT_AI_MODEL, DEFAULT_AI_PRIMARY_PROVIDER } from './ai-models';
import { defaultedAiProvider, defaultedModelId } from './env-helpers';

/**
 * Proveedor principal y modelo de cada tarea, uno por proveedor. La tarea usa
 * el modelo de su proveedor principal y solo pasa al del otro proveedor cuando
 * el principal falla o no tiene clave. El par por defecto cubre las tareas sin
 * configuración propia, como las de Finance.
 */
export const aiModelEnvFields = {
  AI_PRIMARY_PROVIDER_CHAT: defaultedAiProvider(
    'AI_PRIMARY_PROVIDER_CHAT',
    DEFAULT_AI_PRIMARY_PROVIDER,
  ),
  AI_MODEL_GROQ_CHAT: defaultedModelId(
    'AI_MODEL_GROQ_CHAT',
    DEFAULT_AI_MODEL.groq,
  ),
  AI_MODEL_OPENROUTER_CHAT: defaultedModelId(
    'AI_MODEL_OPENROUTER_CHAT',
    DEFAULT_AI_MODEL.openRouter,
  ),
  AI_PRIMARY_PROVIDER_CHAT_SUMMARY: defaultedAiProvider(
    'AI_PRIMARY_PROVIDER_CHAT_SUMMARY',
    DEFAULT_AI_PRIMARY_PROVIDER,
  ),
  AI_MODEL_GROQ_CHAT_SUMMARY: defaultedModelId(
    'AI_MODEL_GROQ_CHAT_SUMMARY',
    DEFAULT_AI_MODEL.groq,
  ),
  AI_MODEL_OPENROUTER_CHAT_SUMMARY: defaultedModelId(
    'AI_MODEL_OPENROUTER_CHAT_SUMMARY',
    DEFAULT_AI_MODEL.openRouter,
  ),
  AI_PRIMARY_PROVIDER_VIEW_SUGGESTIONS: defaultedAiProvider(
    'AI_PRIMARY_PROVIDER_VIEW_SUGGESTIONS',
    DEFAULT_AI_PRIMARY_PROVIDER,
  ),
  AI_MODEL_GROQ_VIEW_SUGGESTIONS: defaultedModelId(
    'AI_MODEL_GROQ_VIEW_SUGGESTIONS',
    DEFAULT_AI_MODEL.groq,
  ),
  AI_MODEL_OPENROUTER_VIEW_SUGGESTIONS: defaultedModelId(
    'AI_MODEL_OPENROUTER_VIEW_SUGGESTIONS',
    DEFAULT_AI_MODEL.openRouter,
  ),
  AI_PRIMARY_PROVIDER_PROACTIVE_SUGGESTION: defaultedAiProvider(
    'AI_PRIMARY_PROVIDER_PROACTIVE_SUGGESTION',
    DEFAULT_AI_PRIMARY_PROVIDER,
  ),
  AI_MODEL_GROQ_PROACTIVE_SUGGESTION: defaultedModelId(
    'AI_MODEL_GROQ_PROACTIVE_SUGGESTION',
    DEFAULT_AI_MODEL.groq,
  ),
  AI_MODEL_OPENROUTER_PROACTIVE_SUGGESTION: defaultedModelId(
    'AI_MODEL_OPENROUTER_PROACTIVE_SUGGESTION',
    DEFAULT_AI_MODEL.openRouter,
  ),
  AI_PRIMARY_PROVIDER_EMAIL_CLASSIFICATION: defaultedAiProvider(
    'AI_PRIMARY_PROVIDER_EMAIL_CLASSIFICATION',
    DEFAULT_AI_PRIMARY_PROVIDER,
  ),
  AI_MODEL_GROQ_EMAIL_CLASSIFICATION: defaultedModelId(
    'AI_MODEL_GROQ_EMAIL_CLASSIFICATION',
    DEFAULT_AI_MODEL.groq,
  ),
  AI_MODEL_OPENROUTER_EMAIL_CLASSIFICATION: defaultedModelId(
    'AI_MODEL_OPENROUTER_EMAIL_CLASSIFICATION',
    DEFAULT_AI_MODEL.openRouter,
  ),
  AI_PRIMARY_PROVIDER_DEFAULT: defaultedAiProvider(
    'AI_PRIMARY_PROVIDER_DEFAULT',
    DEFAULT_AI_PRIMARY_PROVIDER,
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
