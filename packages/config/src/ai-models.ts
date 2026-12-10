/**
 * Modelo y proveedor con los que arranca cada tarea de IA mientras el dueño no
 * configure otro. Todas las tareas usan este par por defecto. Groq es el
 * principal y OpenRouter el respaldo (#402); una tarea no alterna de proveedor
 * mientras el principal responde.
 */
export const DEFAULT_AI_MODEL = {
  groq: 'qwen/qwen3.8-27b',
  openRouter: 'deepseek/deepseek-v4-flash',
} as const;

/** Proveedor principal con el que arrancan todas las tareas. */
export const DEFAULT_AI_PRIMARY_PROVIDER = 'groq' as const;

/** Valores aceptados por las variables que eligen el proveedor principal. */
export const AI_PROVIDER_ENV_VALUES = ['groq', 'openrouter'] as const;

export type AiProviderEnvValue = (typeof AI_PROVIDER_ENV_VALUES)[number];
