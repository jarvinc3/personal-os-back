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
import { isLocaleTag } from '../domain/locale';
import { isIanaTimeZone } from '../domain/timezone';
import type { UpdateProfileDto } from '../presentation/dto/update-profile.dto';
import { usersActionInput } from './users-ai-input';
import { PROFILE_VIEW_PROPERTIES, profileView } from './users-ai-views';

const FULL_NAME_MAX_CHARS = 120;
const TIMEZONE_MAX_CHARS = 100;
const LOCALE_MAX_CHARS = 20;
const AVATAR_MAX_CHARS = 500;

const PROFILE_FIELDS = ['fullName', 'timezone', 'locale', 'avatarUrl'] as const;

type ProfileField = (typeof PROFILE_FIELDS)[number];

type ProfileView = {
  fullName: string;
  avatarUrl: string | null;
  timezone: string;
  locale: string;
};

const UPDATE_INPUT = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1)
      .max(FULL_NAME_MAX_CHARS)
      .describe('Nombre completo que el usuario quiere mostrar.')
      .optional(),
    timezone: z
      .string()
      .max(TIMEZONE_MAX_CHARS)
      .refine(isIanaTimeZone, 'Zona horaria IANA desconocida')
      .describe('Zona horaria IANA, por ejemplo America/Santo_Domingo.')
      .optional(),
    locale: z
      .string()
      .max(LOCALE_MAX_CHARS)
      .refine(isLocaleTag, 'Etiqueta de idioma inválida')
      .describe('Idioma BCP-47, por ejemplo es-DO o en-US.')
      .optional(),
    avatarUrl: z
      .string()
      .trim()
      .min(1)
      .max(AVATAR_MAX_CHARS)
      .nullable()
      .describe('Dirección de la foto; null la quita.')
      .optional(),
  })
  .strict()
  .refine(
    (value) => changedProfileFields(value).length > 0,
    'Indica al menos un campo del perfil',
  );

const PREVIOUS_PROPERTIES: Record<string, JsonObject> = {
  fullName: { type: 'string' },
  avatarUrl: { type: ['string', 'null'] },
  timezone: { type: 'string' },
  locale: { type: 'string' },
};

const RESULT_PROPERTIES: Record<string, JsonObject> = {
  ...PROFILE_VIEW_PROPERTIES,
  previous: {
    type: 'object',
    properties: { ...PREVIOUS_PROPERTIES },
    required: [],
    additionalProperties: false,
  },
};

export function userProfileUpdateDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'user_profile_update',
    moduleSlug: ACCOUNT_SCOPE_MODULE_SLUG,
    title: 'Actualizar mi perfil',
    version: 1,
    description:
      'Cambia el nombre, el idioma, la zona horaria o la foto del perfil. Cambia solo los campos que indiques y se deshace devolviendo los valores anteriores. El idioma y la zona también deciden cómo se muestran fechas e importes.',
    input: usersActionInput(UPDATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...RESULT_PROPERTIES },
      required: Object.keys(RESULT_PROPERTIES),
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
        typeof output.fullName !== 'string' ||
        typeof output.locale !== 'string' ||
        typeof output.timezone !== 'string'
      ) {
        throw new Error('User profile output is invalid');
      }
      return output;
    },
  });
}

export async function executeUserProfileUpdate({
  users,
  userId,
  args,
}: {
  users: UsersService;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPDATE_INPUT.parse(args);
  const current = await requireProfile({ users, userId });
  const updated = await users.updateProfile(userId, input);
  return {
    ...profileView(updated),
    previous: previousProfileValues({
      current,
      changed: changedProfileFields(input),
    }),
  };
}

function changedProfileFields(input: object): ProfileField[] {
  const fields = input as Record<string, unknown>;
  return PROFILE_FIELDS.filter((field) => fields[field] !== undefined);
}

/** Solo los campos tocados: la inversa no reescribe lo que nadie cambió. */
function previousProfileValues({
  current,
  changed,
}: {
  current: ProfileView;
  changed: readonly ProfileField[];
}): JsonObject {
  const previous: JsonObject = {};
  for (const field of changed) {
    previous[field] = current[field];
  }
  return previous;
}

type StoredProfileUpdate = {
  changed: readonly ProfileField[];
  previous: Record<string, unknown>;
};

function storedProfileUpdate({
  payload,
  appliedResult,
}: AiActionUndoInput): StoredProfileUpdate {
  const applied = asJsonObject(appliedResult) ?? {};
  const previous = asJsonObject(applied.previous);
  if (!previous) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no previous profile values',
      {},
    );
  }
  const changed = PROFILE_FIELDS.filter(
    (field) => previous[field] !== undefined || payload[field] !== undefined,
  );
  if (changed.length === 0) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no profile fields',
      {},
    );
  }
  return { changed, previous };
}

/** Deshacer solo procede si el perfil sigue como lo dejó la acción. */
export function userProfileUndoCheck({
  users,
}: {
  users: UsersService;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedProfileUpdate(input);
    const current = await findProfile({ users, userId: ctx.userId });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asJsonObject(input.appliedResult) ?? {};
    const untouched = stored.changed.every(
      (field) => current[field] === applied[field],
    );
    return untouched ? null : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa: devuelve cada campo tocado al valor que tenía antes. */
export function userProfileUndo({
  users,
}: {
  users: UsersService;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedProfileUpdate(input);
    const updated = await users.updateProfile(
      ctx.userId,
      restoreProfileCommand(stored),
    );
    return {
      restoredFields: [...stored.changed],
      ...profileView(updated),
    };
  };
}

function restoreProfileCommand({
  changed,
  previous,
}: StoredProfileUpdate): UpdateProfileDto {
  const command: UpdateProfileDto = {};
  for (const field of changed) {
    if (field === 'avatarUrl') {
      command.avatarUrl = previous[field] as string | null;
      continue;
    }
    command[field] = String(previous[field]);
  }
  return command;
}

/** Sin perfil no hay nada que cambiar: el usuario ya no existe. */
async function requireProfile({
  users,
  userId,
}: {
  users: UsersService;
  userId: string;
}): Promise<ProfileView> {
  const profile = await findProfile({ users, userId });
  if (!profile) {
    throw new AiCapabilityError('USER_NOT_FOUND', 'User not found', {});
  }
  return profile;
}

async function findProfile({
  users,
  userId,
}: {
  users: UsersService;
  userId: string;
}): Promise<ProfileView | null> {
  try {
    return await users.findById(userId);
  } catch (error) {
    if (error instanceof NotFoundException) {
      return null;
    }
    throw error;
  }
}
