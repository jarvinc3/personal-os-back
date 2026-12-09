import type { ConfigService } from '@nestjs/config';
import { DEFAULT_AI_MODEL, type Env } from '@personal-os/config';
import { AI_TASK } from './ai-tasks';

export type AiProviderId = 'groq' | 'openRouter';

/**
 * Modelo configurado de cada tarea para cada proveedor. `default` es el par de
 * las tareas sin modelo propio, para que ninguna llamada se quede sin modelo.
 */
export type AiTaskModels = {
  readonly groq: Readonly<Record<string, string>>;
  readonly openRouter: Readonly<Record<string, string>>;
  readonly default: Readonly<Record<AiProviderId, string>>;
};

/** Variables que definen el modelo de cada tarea. */
export const AI_MODEL_ENV_KEYS = [
  'AI_MODEL_GROQ_CHAT',
  'AI_MODEL_OPENROUTER_CHAT',
  'AI_MODEL_GROQ_CHAT_SUMMARY',
  'AI_MODEL_OPENROUTER_CHAT_SUMMARY',
  'AI_MODEL_GROQ_VIEW_SUGGESTIONS',
  'AI_MODEL_OPENROUTER_VIEW_SUGGESTIONS',
  'AI_MODEL_GROQ_PROACTIVE_SUGGESTION',
  'AI_MODEL_OPENROUTER_PROACTIVE_SUGGESTION',
  'AI_MODEL_GROQ_EMAIL_CLASSIFICATION',
  'AI_MODEL_OPENROUTER_EMAIL_CLASSIFICATION',
  'AI_MODEL_GROQ_DEFAULT',
  'AI_MODEL_OPENROUTER_DEFAULT',
] as const;

export type AiModelEnvKey = (typeof AI_MODEL_ENV_KEYS)[number];

/** Lee una variable de modelo sin validar: el schema Zod ya validó al boot. */
export type AiModelEnvReader = (key: AiModelEnvKey) => string | undefined;

const DEFAULT_PAIR = {
  groq: DEFAULT_AI_MODEL.groq,
  openRouter: DEFAULT_AI_MODEL.openRouter,
} as const;

/**
 * Arma el mapa de modelos por tarea. Un valor vacío usa el modelo por defecto
 * documentado, el mismo con el que arrancaron todas las tareas.
 */
export function readAiTaskModels(get: AiModelEnvReader): AiTaskModels {
  const configured = (key: AiModelEnvKey, fallback: string): string => {
    const value = get(key)?.trim();
    return value || fallback;
  };

  return {
    groq: {
      [AI_TASK.CHAT]: configured('AI_MODEL_GROQ_CHAT', DEFAULT_PAIR.groq),
      [AI_TASK.CHAT_SUMMARY]: configured(
        'AI_MODEL_GROQ_CHAT_SUMMARY',
        DEFAULT_PAIR.groq,
      ),
      [AI_TASK.VIEW_SUGGESTIONS]: configured(
        'AI_MODEL_GROQ_VIEW_SUGGESTIONS',
        DEFAULT_PAIR.groq,
      ),
      [AI_TASK.PROACTIVE_SUGGESTION]: configured(
        'AI_MODEL_GROQ_PROACTIVE_SUGGESTION',
        DEFAULT_PAIR.groq,
      ),
      [AI_TASK.EMAIL_CLASSIFICATION]: configured(
        'AI_MODEL_GROQ_EMAIL_CLASSIFICATION',
        DEFAULT_PAIR.groq,
      ),
    },
    openRouter: {
      [AI_TASK.CHAT]: configured(
        'AI_MODEL_OPENROUTER_CHAT',
        DEFAULT_PAIR.openRouter,
      ),
      [AI_TASK.CHAT_SUMMARY]: configured(
        'AI_MODEL_OPENROUTER_CHAT_SUMMARY',
        DEFAULT_PAIR.openRouter,
      ),
      [AI_TASK.VIEW_SUGGESTIONS]: configured(
        'AI_MODEL_OPENROUTER_VIEW_SUGGESTIONS',
        DEFAULT_PAIR.openRouter,
      ),
      [AI_TASK.PROACTIVE_SUGGESTION]: configured(
        'AI_MODEL_OPENROUTER_PROACTIVE_SUGGESTION',
        DEFAULT_PAIR.openRouter,
      ),
      [AI_TASK.EMAIL_CLASSIFICATION]: configured(
        'AI_MODEL_OPENROUTER_EMAIL_CLASSIFICATION',
        DEFAULT_PAIR.openRouter,
      ),
    },
    default: {
      groq: configured('AI_MODEL_GROQ_DEFAULT', DEFAULT_PAIR.groq),
      openRouter: configured(
        'AI_MODEL_OPENROUTER_DEFAULT',
        DEFAULT_PAIR.openRouter,
      ),
    },
  };
}

/** Atajo para leer los modelos del entorno ya validado por Nest. */
export function configAiTaskModels(
  config: ConfigService<Env, true>,
): AiTaskModels {
  return readAiTaskModels((key) => config.get(key, { infer: true }));
}

/**
 * Modelo que la tarea usa en el proveedor que eligió el round robin. Una tarea
 * sin modelo propio, o una llamada sin tarea, usa el par por defecto.
 */
export function modelForTask({
  provider,
  task,
  models,
}: {
  provider: AiProviderId;
  task?: string;
  models: AiTaskModels;
}): string {
  if (task) {
    const configured = models[provider][task];
    if (configured) {
      return configured;
    }
  }
  return models.default[provider];
}

/** Resolve el modelo de una tarea para el proveedor que lo pide. */
export function taskModelResolver({
  provider,
  models,
}: {
  provider: AiProviderId;
  models: AiTaskModels;
}): (task?: string) => string {
  return (task?: string) => modelForTask({ provider, task, models });
}
