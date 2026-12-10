import type { ConfigService } from '@nestjs/config';
import {
  DEFAULT_AI_MODEL,
  DEFAULT_AI_PRIMARY_PROVIDER,
  type Env,
} from '@personal-os/config';
import { AI_TASK } from './ai-tasks';

export type AiProviderId = 'groq' | 'openRouter';

/**
 * Modelo de cada tarea para cada proveedor, el proveedor principal de la tarea
 * y el par que usan las tareas sin configuración propia. El respaldo de una
 * tarea es el otro proveedor: una llamada nunca alterna mientras el principal
 * responde.
 */
export type AiTaskModels = {
  readonly groq: Readonly<Record<string, string>>;
  readonly openRouter: Readonly<Record<string, string>>;
  readonly default: Readonly<Record<AiProviderId, string>>;
  readonly primary: Readonly<Record<string, AiProviderId>>;
  readonly defaultPrimary: AiProviderId;
};

/** Token con el que el módulo comparte esta configuración con los servicios. */
export const AI_TASK_MODELS = Symbol('personal-os.ai-task-models');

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

/** Variables que definen el proveedor principal de cada tarea. */
export const AI_PRIMARY_PROVIDER_ENV_KEYS = [
  'AI_PRIMARY_PROVIDER_CHAT',
  'AI_PRIMARY_PROVIDER_CHAT_SUMMARY',
  'AI_PRIMARY_PROVIDER_VIEW_SUGGESTIONS',
  'AI_PRIMARY_PROVIDER_PROACTIVE_SUGGESTION',
  'AI_PRIMARY_PROVIDER_EMAIL_CLASSIFICATION',
  'AI_PRIMARY_PROVIDER_DEFAULT',
] as const;

export type AiModelEnvKey =
  | (typeof AI_MODEL_ENV_KEYS)[number]
  | (typeof AI_PRIMARY_PROVIDER_ENV_KEYS)[number];

/** Lee una variable de IA sin validar: el schema Zod ya validó al arrancar. */
export type AiModelEnvReader = (key: AiModelEnvKey) => string | undefined;

const DEFAULT_PAIR = {
  groq: DEFAULT_AI_MODEL.groq,
  openRouter: DEFAULT_AI_MODEL.openRouter,
} as const;

/**
 * Traduce el valor del entorno al identificador interno. Un proveedor
 * desconocido no tiene cliente y no debe llegar hasta aquí: el schema lo
 * rechaza al arrancar.
 */
function parseProviderId(value: string | undefined): AiProviderId | null {
  const normalized = value?.trim().toLowerCase();
  if (normalized === 'groq') {
    return 'groq';
  }
  if (normalized === 'openrouter') {
    return 'openRouter';
  }
  return null;
}

/**
 * Arma el mapa de modelos por tarea. Un valor vacío usa el modelo por defecto
 * documentado, el mismo con el que arrancaron todas las tareas.
 */
export function readAiTaskModels(get: AiModelEnvReader): AiTaskModels {
  const configuredModel = (key: AiModelEnvKey, fallback: string): string => {
    const value = get(key)?.trim();
    return value || fallback;
  };
  const configuredPrimary = (key: AiModelEnvKey): AiProviderId => {
    const value = get(key)?.trim();
    if (!value) {
      return DEFAULT_AI_PRIMARY_PROVIDER;
    }
    const provider = parseProviderId(value);
    if (!provider) {
      throw new Error(`Unknown AI provider in ${key}: ${value}`);
    }
    return provider;
  };

  return {
    groq: {
      [AI_TASK.CHAT]: configuredModel('AI_MODEL_GROQ_CHAT', DEFAULT_PAIR.groq),
      [AI_TASK.CHAT_SUMMARY]: configuredModel(
        'AI_MODEL_GROQ_CHAT_SUMMARY',
        DEFAULT_PAIR.groq,
      ),
      [AI_TASK.VIEW_SUGGESTIONS]: configuredModel(
        'AI_MODEL_GROQ_VIEW_SUGGESTIONS',
        DEFAULT_PAIR.groq,
      ),
      [AI_TASK.PROACTIVE_SUGGESTION]: configuredModel(
        'AI_MODEL_GROQ_PROACTIVE_SUGGESTION',
        DEFAULT_PAIR.groq,
      ),
      [AI_TASK.EMAIL_CLASSIFICATION]: configuredModel(
        'AI_MODEL_GROQ_EMAIL_CLASSIFICATION',
        DEFAULT_PAIR.groq,
      ),
    },
    openRouter: {
      [AI_TASK.CHAT]: configuredModel(
        'AI_MODEL_OPENROUTER_CHAT',
        DEFAULT_PAIR.openRouter,
      ),
      [AI_TASK.CHAT_SUMMARY]: configuredModel(
        'AI_MODEL_OPENROUTER_CHAT_SUMMARY',
        DEFAULT_PAIR.openRouter,
      ),
      [AI_TASK.VIEW_SUGGESTIONS]: configuredModel(
        'AI_MODEL_OPENROUTER_VIEW_SUGGESTIONS',
        DEFAULT_PAIR.openRouter,
      ),
      [AI_TASK.PROACTIVE_SUGGESTION]: configuredModel(
        'AI_MODEL_OPENROUTER_PROACTIVE_SUGGESTION',
        DEFAULT_PAIR.openRouter,
      ),
      [AI_TASK.EMAIL_CLASSIFICATION]: configuredModel(
        'AI_MODEL_OPENROUTER_EMAIL_CLASSIFICATION',
        DEFAULT_PAIR.openRouter,
      ),
    },
    default: {
      groq: configuredModel('AI_MODEL_GROQ_DEFAULT', DEFAULT_PAIR.groq),
      openRouter: configuredModel(
        'AI_MODEL_OPENROUTER_DEFAULT',
        DEFAULT_PAIR.openRouter,
      ),
    },
    primary: {
      [AI_TASK.CHAT]: configuredPrimary('AI_PRIMARY_PROVIDER_CHAT'),
      [AI_TASK.CHAT_SUMMARY]: configuredPrimary(
        'AI_PRIMARY_PROVIDER_CHAT_SUMMARY',
      ),
      [AI_TASK.VIEW_SUGGESTIONS]: configuredPrimary(
        'AI_PRIMARY_PROVIDER_VIEW_SUGGESTIONS',
      ),
      [AI_TASK.PROACTIVE_SUGGESTION]: configuredPrimary(
        'AI_PRIMARY_PROVIDER_PROACTIVE_SUGGESTION',
      ),
      [AI_TASK.EMAIL_CLASSIFICATION]: configuredPrimary(
        'AI_PRIMARY_PROVIDER_EMAIL_CLASSIFICATION',
      ),
    },
    defaultPrimary: configuredPrimary('AI_PRIMARY_PROVIDER_DEFAULT'),
  };
}

/** Atajo para leer los modelos del entorno ya validado por Nest. */
export function configAiTaskModels(
  config: ConfigService<Env, true>,
): AiTaskModels {
  return readAiTaskModels((key) => config.get(key, { infer: true }));
}

/** El otro proveedor del par: el respaldo del principal. */
export function otherProvider(provider: AiProviderId): AiProviderId {
  return provider === 'groq' ? 'openRouter' : 'groq';
}

/** Nombre visible del proveedor, el mismo que publica la telemetría. */
export function providerLabel(provider: AiProviderId): string {
  return provider === 'groq' ? 'Groq' : 'OpenRouter';
}

/** Identificador interno a partir del nombre que usan los clientes. */
export function providerIdFromName(name: string): AiProviderId | null {
  return parseProviderId(name);
}

/** Proveedor principal de la tarea; las tareas sin modelo propio usan el par. */
export function primaryProviderForTask({
  task,
  models,
}: {
  task?: string;
  models: AiTaskModels;
}): AiProviderId {
  if (task) {
    const configured = models.primary[task];
    if (configured) {
      return configured;
    }
  }
  return models.defaultPrimary;
}

/**
 * Orden fijo de la llamada: principal de la tarea y luego el otro proveedor.
 * Una preferencia explícita (el proveedor del perfil) invierte el par cuando
 * está configurada; un valor desconocido o sin clave se ignora.
 */
export function providerOrderForTask({
  task,
  models,
  preferredProvider,
  availableProviders,
}: {
  task?: string;
  models: AiTaskModels;
  preferredProvider?: string | null;
  availableProviders?: ReadonlySet<AiProviderId>;
}): readonly [AiProviderId, AiProviderId] {
  const primary = primaryProviderForTask({ task, models });
  const fallback = otherProvider(primary);
  const preferred = parseProviderId(preferredProvider ?? undefined);
  const preferredIsAvailable =
    preferred === fallback &&
    (!availableProviders || availableProviders.has(preferred));
  if (preferredIsAvailable) {
    return [fallback, primary];
  }
  return [primary, fallback];
}

/** Modelo que la tarea usa en el proveedor que la llamada eligió. */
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

/** Resuelve el modelo de una tarea para el proveedor que lo pide. */
export function taskModelResolver({
  provider,
  models,
}: {
  provider: AiProviderId;
  models: AiTaskModels;
}): (task?: string) => string {
  return (task?: string) => modelForTask({ provider, task, models });
}
