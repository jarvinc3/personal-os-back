import { z } from 'zod';
import {
  AI_PROVIDER_ENV_VALUES,
  DEFAULT_AI_PRIMARY_PROVIDER,
  type AiProviderEnvValue,
} from './ai-models';
import { parseStrictEnvBoolean } from './parse-env-boolean';

export const NODE_ENVIRONMENTS = ['development', 'production', 'test'] as const;

export type NodeEnvironment = (typeof NODE_ENVIRONMENTS)[number];

export const optionalApiKey = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = value?.trim();
    if (!trimmed || trimmed.startsWith('YOUR_')) {
      return undefined;
    }
    return trimmed;
  });

/**
 * Identificador de modelo tal como lo publica el proveedor: `proveedor/modelo`.
 * Un valor vacío usa el default documentado; uno con espacios o sin barra falla
 * al arrancar con el nombre de la variable, para no llamar a un modelo que no
 * existe en silencio.
 */
const MODEL_ID_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._:-]*$/;

export const defaultedModelId = (fieldName: string, defaultValue: string) =>
  z.preprocess(
    (value) =>
      typeof value === 'string' && value.trim() === '' ? undefined : value,
    z
      .string()
      .trim()
      .regex(
        MODEL_ID_PATTERN,
        `${fieldName} must look like provider/model, for example ${defaultValue}`,
      )
      .default(defaultValue),
  );

/**
 * Proveedor de IA por variable: `groq` u `openrouter`, sin distinguir
 * mayúsculas. Cualquier otro valor falla al arrancar con el nombre de la
 * variable, porque un proveedor desconocido no tiene cliente configurado.
 */
export const defaultedAiProvider = (
  fieldName: string,
  defaultValue: AiProviderEnvValue = DEFAULT_AI_PRIMARY_PROVIDER,
) =>
  z.preprocess(
    (value) =>
      typeof value === 'string' && value.trim() === '' ? undefined : value,
    z
      .string()
      .trim()
      .toLowerCase()
      .pipe(
        z.enum(AI_PROVIDER_ENV_VALUES, {
          message: `${fieldName} must be groq or openrouter`,
        }),
      )
      .default(defaultValue),
  );

/** Positive integer env value; a blank string falls back to the default. */
export const defaultedPositiveInt = (defaultValue: number) =>
  z.preprocess(
    (value) =>
      typeof value === 'string' && value.trim() === '' ? undefined : value,
    z.coerce.number().int().positive().default(defaultValue),
  );

function strictBooleanTransform(fieldName: string) {
  return (value: unknown, ctx: z.RefinementCtx) => {
    try {
      return parseStrictEnvBoolean(value, fieldName);
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        message:
          error instanceof Error
            ? error.message
            : 'Invalid boolean environment value',
      });
      return z.NEVER;
    }
  };
}

/** true/false/1/0 only — never treat the string "false" as true. */
export const optionalStrictBoolean = z
  .unknown()
  .optional()
  .transform(strictBooleanTransform('DATABASE_SSL_REJECT_UNAUTHORIZED'));

/** Strict boolean that falls back to `defaultValue` when unset. */
export const defaultedStrictBoolean = (
  fieldName: string,
  defaultValue: boolean,
): z.ZodType<boolean> =>
  z
    .unknown()
    .optional()
    .transform(
      (value, ctx) =>
        strictBooleanTransform(fieldName)(value, ctx) ?? defaultValue,
    );

/**
 * Dominios bancarios que el piloto deja llegar al modelo. Son el valor por
 * defecto de `AI_EMAIL_BANK_SENDER_DOMAINS`; los subdominios se aceptan.
 *
 * Popular envía desde `popularenlinea.com` (no desde `popular.com.do`) y Qik
 * desde `mail.qik.com.do`, que cuelga de `qik.com.do`. APAP y Banco Santa Cruz
 * usan `apap.com.do`, `bsc.com.do` y `santacruz.com.do`; los subdominios como
 * `statements.apap.com.do` se aceptan por colgar de su dominio.
 */
export const DEFAULT_BANK_SENDER_DOMAINS = [
  'bhd.com.do',
  'popular.com.do',
  'popularenlinea.com',
  'qik.do',
  'qik.com.do',
  'apap.com.do',
  'bsc.com.do',
  'santacruz.com.do',
  'banreservas.com',
  'scotiabank.com.do',
  'bancosantacruz.com.do',
  'bancolopezdeharo.com',
  'vimenca.com',
  'bancocaribe.com.do',
  'promerica.com.do',
  'bdi.com.do',
  'alaver.com.do',
].join(',');
