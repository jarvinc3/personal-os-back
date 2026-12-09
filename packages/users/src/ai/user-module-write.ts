import { NotFoundException } from '@nestjs/common';
import {
  ACCOUNT_SCOPE_MODULE_SLUG,
  AiCapabilityError,
  asJsonObject,
  defineAiAction,
  type AiActionHandler,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { UsersService } from '../application/users.service';
import { usersActionInput } from './users-ai-input';

/** Mismo tope que el DTO de la ruta: el config no puede crecer sin control. */
const MODULE_CONFIG_MAX_JSON_CHARS = 8_000;
const FINANCE_MODULE_SLUG = 'finance';
const BASE_CURRENCY_KEY = 'baseCurrency';

const CONFIG_INPUT = z
  .record(z.string(), z.unknown())
  .refine(
    (value) => JSON.stringify(value).length <= MODULE_CONFIG_MAX_JSON_CHARS,
    `config no puede pasar de ${MODULE_CONFIG_MAX_JSON_CHARS} caracteres`,
  );

const TOGGLE_INPUT = z
  .object({
    slug: z.string().trim().min(1).describe('Módulo, por ejemplo finance.'),
    isEnabled: z
      .boolean()
      .describe('true lo enciende para el usuario, false lo apaga.'),
  })
  .strict();

const SETTINGS_INPUT = z
  .object({
    slug: z.string().trim().min(1).describe('Módulo, por ejemplo finance.'),
    config: CONFIG_INPUT.describe(
      'Cambios de ajustes del módulo; se mezclan con los que ya tiene.',
    ),
  })
  .strict();

const TOGGLE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  slug: { type: 'string' },
  isEnabled: { type: 'boolean' },
  previousEnabled: { type: 'boolean' },
};

const SETTINGS_RESULT_PROPERTIES: Record<string, JsonObject> = {
  slug: { type: 'string' },
  config: { type: 'object' },
  previous: { type: 'object' },
};

export function userModuleToggleDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'user_module_toggle',
    moduleSlug: ACCOUNT_SCOPE_MODULE_SLUG,
    title: 'Encender o apagar un módulo',
    version: 1,
    description:
      'Enciende o apaga un módulo del usuario. Apagado, el módulo deja de ofrecer sus acciones desde el mensaje siguiente. Se deshace devolviendo el estado anterior.',
    input: usersActionInput(TOGGLE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...TOGGLE_RESULT_PROPERTIES },
      required: Object.keys(TOGGLE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: 'USER_PREFERENCE',
    handler,
    undo,
    undoCheck,
    validateOutput(value) {
      const output = asJsonObject(value);
      if (
        !output ||
        typeof output.slug !== 'string' ||
        typeof output.isEnabled !== 'boolean'
      ) {
        throw new Error('User module toggle output is invalid');
      }
      return output;
    },
  });
}

export function userModuleSettingsDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'user_module_settings_update',
    moduleSlug: ACCOUNT_SCOPE_MODULE_SLUG,
    title: 'Cambiar los ajustes de un módulo',
    version: 1,
    description:
      'Cambia los ajustes de un módulo del usuario; el descriptor del módulo valida el cambio. Se deshace devolviendo cada valor tocado al que tenía. La moneda base de Finanzas no va por aquí: usa finance_base_currency_update, que reconvierte los montos.',
    input: usersActionInput(SETTINGS_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...SETTINGS_RESULT_PROPERTIES },
      required: Object.keys(SETTINGS_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: 'USER_PREFERENCE',
    handler,
    undo,
    undoCheck,
    validateOutput(value) {
      const output = asJsonObject(value);
      if (
        !output ||
        typeof output.slug !== 'string' ||
        !asJsonObject(output.config) ||
        !asJsonObject(output.previous)
      ) {
        throw new Error('User module settings output is invalid');
      }
      return output;
    },
  });
}

export async function executeUserModuleToggle({
  users,
  userId,
  args,
}: {
  users: UsersService;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = TOGGLE_INPUT.parse(args);
  requireKnownModule({ users, slug: input.slug });
  const current = await users.findById(userId);
  const previousEnabled = moduleState(current, input.slug).isEnabled;
  const updated = await users.updateModuleConfig(userId, input.slug, {
    isEnabled: input.isEnabled,
  });
  return {
    slug: input.slug,
    isEnabled: moduleState(updated, input.slug).isEnabled,
    previousEnabled,
  };
}

export async function executeUserModuleSettingsUpdate({
  users,
  userId,
  args,
}: {
  users: UsersService;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = SETTINGS_INPUT.parse(args);
  const patch = input.config as JsonObject;
  requireKnownModule({ users, slug: input.slug });
  assertDedicatedAction({ slug: input.slug, config: patch });
  const current = await users.findById(userId);
  const previousConfig = moduleState(current, input.slug).config;
  const updated = await users.updateModuleConfig(userId, input.slug, {
    config: patch,
  });
  return {
    slug: input.slug,
    config: moduleState(updated, input.slug).config,
    previous: pickPatchValues(previousConfig, patch),
  };
}

/**
 * La moneda base mueve todos los montos base y necesita su reconversión: un
 * patch de config la dejaría guardada sin recalcular nada.
 */
function assertDedicatedAction({
  slug,
  config,
}: {
  slug: string;
  config: JsonObject;
}): void {
  if (slug === FINANCE_MODULE_SLUG && BASE_CURRENCY_KEY in config) {
    throw new AiCapabilityError(
      'MODULE_SETTINGS_REQUIRES_DEDICATED_ACTION',
      'La moneda base se cambia con finance_base_currency_update',
      { slug, key: BASE_CURRENCY_KEY },
    );
  }
}

/** Un módulo sin fila está apagado; sin config guardada, vacío. */
function moduleState(
  profile: Awaited<ReturnType<UsersService['findById']>>,
  slug: string,
): { isEnabled: boolean; config: JsonObject } {
  const row = profile.userModules.find(
    (userModule) => userModule.slug === slug,
  );
  return {
    isEnabled: row?.isEnabled ?? false,
    config: asJsonObject(row?.config) ?? {},
  };
}

function requireKnownModule({
  users,
  slug,
}: {
  users: UsersService;
  slug: string;
}): void {
  const known = users.knownModuleSlugs();
  if (known.includes(slug)) {
    return;
  }
  throw new AiCapabilityError(
    'MODULE_NOT_FOUND',
    `Módulo desconocido: ${slug}`,
    {
      slug,
      knownModules: [...known],
    },
  );
}

/** Los valores que el patch toca, tal como estaban antes. */
function pickPatchValues(current: JsonObject, patch: JsonObject): JsonObject {
  const previous: JsonObject = {};
  for (const [key, value] of Object.entries(patch)) {
    if (isPlainObject(value) && isPlainObject(current[key])) {
      previous[key] = pickPatchValues(current[key], value);
      continue;
    }
    previous[key] = current[key] ?? null;
  }
  return previous;
}

function isPlainObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function storedToggle(input: AiActionUndoInput): {
  slug: string;
  isEnabled: boolean;
  previousEnabled: boolean;
} {
  const applied = asJsonObject(input.appliedResult) ?? {};
  const slug = applied.slug ?? input.payload.slug;
  const isEnabled = applied.isEnabled ?? input.payload.isEnabled;
  // El estado anterior lo deja el resultado; sin él no se puede deshacer sin
  // adivinar si el módulo estaba encendido.
  const previousEnabled = applied.previousEnabled;
  if (
    typeof slug !== 'string' ||
    typeof isEnabled !== 'boolean' ||
    typeof previousEnabled !== 'boolean'
  ) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no module toggle',
      {},
    );
  }
  return { slug, isEnabled, previousEnabled };
}

function storedSettings(input: AiActionUndoInput): {
  slug: string;
  previous: JsonObject;
} {
  const applied = asJsonObject(input.appliedResult) ?? {};
  const slug = applied.slug ?? input.payload.slug;
  const previous = asJsonObject(applied.previous);
  if (typeof slug !== 'string' || !previous) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no module settings',
      {},
    );
  }
  return { slug, previous };
}

/** Deshacer el interruptor solo procede si el módulo sigue como lo dejó. */
export function userModuleToggleUndoCheck({
  users,
}: {
  users: UsersService;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedToggle(input);
    const current = await findProfile({ users, userId: ctx.userId });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    return moduleState(current, stored.slug).isEnabled === stored.isEnabled
      ? null
      : 'UNDO_TARGET_CHANGED';
  };
}

export function userModuleToggleUndo({
  users,
}: {
  users: UsersService;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedToggle(input);
    await users.updateModuleConfig(ctx.userId, stored.slug, {
      isEnabled: stored.previousEnabled,
    });
    return { slug: stored.slug, isEnabled: stored.previousEnabled };
  };
}

/** Deshacer los ajustes solo procede si los valores tocados siguen igual. */
export function userModuleSettingsUndoCheck({
  users,
}: {
  users: UsersService;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedSettings(input);
    const current = await findProfile({ users, userId: ctx.userId });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = moduleState(current, stored.slug).config;
    return sameValues(applied, stored.previous) ? null : 'UNDO_TARGET_CHANGED';
  };
}

export function userModuleSettingsUndo({
  users,
}: {
  users: UsersService;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedSettings(input);
    const updated = await users.updateModuleConfig(ctx.userId, stored.slug, {
      config: stored.previous,
    });
    return {
      slug: stored.slug,
      restored: moduleState(updated, stored.slug).config,
    };
  };
}

/** Compara solo las claves que la acción tocó, no el config entero. */
function sameValues(current: JsonObject, expected: JsonObject): boolean {
  for (const [key, value] of Object.entries(expected)) {
    const currentValue = current[key];
    if (isPlainObject(value)) {
      if (!isPlainObject(currentValue) || !sameValues(currentValue, value)) {
        return false;
      }
      continue;
    }
    if (currentValue !== value) {
      return false;
    }
  }
  return true;
}

async function findProfile({
  users,
  userId,
}: {
  users: UsersService;
  userId: string;
}): Promise<Awaited<ReturnType<UsersService['findById']>> | null> {
  try {
    return await users.findById(userId);
  } catch (error) {
    if (error instanceof NotFoundException) {
      return null;
    }
    throw error;
  }
}
