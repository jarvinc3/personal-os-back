import { NotFoundException } from '@nestjs/common';
import {
  ACCOUNT_SCOPE_MODULE_SLUG,
  AiCapabilityError,
  asJsonObject,
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { UsersService } from '../application/users.service';
import { parseUserPreferences } from '../domain/parse-user-preferences';
import { usersActionInput } from './users-ai-input';

const GET_INPUT = z.object({}).strict();

const NULLABLE_STRING: JsonObject = { type: ['string', 'null'] };

const PROFILE_PROPERTIES: Record<string, JsonObject> = {
  fullName: { type: 'string' },
  timezone: { type: 'string' },
  locale: { type: 'string' },
  weekStartsOn: { type: 'number' },
  activeModules: { type: 'array', items: { type: 'string' } },
  lastSeenReleaseVersion: NULLABLE_STRING,
};

export function userProfileGetDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'user_profile_get',
    moduleSlug: ACCOUNT_SCOPE_MODULE_SLUG,
    title: 'Consultar mi perfil',
    version: 1,
    description:
      'Devuelve tu nombre, zona horaria, idioma, inicio de semana, módulos activos y la última versión de Novedades que viste. No incluye ajustes de IA ni preferencias internas.',
    input: usersActionInput(GET_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...PROFILE_PROPERTIES },
      required: Object.keys(PROFILE_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asJsonObject(value);
      if (
        !output ||
        typeof output.fullName !== 'string' ||
        typeof output.timezone !== 'string' ||
        typeof output.locale !== 'string' ||
        typeof output.weekStartsOn !== 'number' ||
        !Array.isArray(output.activeModules) ||
        !output.activeModules.every((slug) => typeof slug === 'string') ||
        !(
          typeof output.lastSeenReleaseVersion === 'string' ||
          output.lastSeenReleaseVersion === null
        )
      ) {
        throw new Error('User profile output is invalid');
      }
      return output;
    },
  });
}

export async function executeUserProfileGet({
  users,
  userId,
}: {
  users: UsersService;
  userId: string;
}): Promise<JsonObject> {
  const profile = await findProfile({ users, userId });
  if (!profile) {
    throw new AiCapabilityError('USER_NOT_FOUND', 'User not found', {});
  }
  const weekStartsOn = parseUserPreferences(profile.preferences, {
    locale: profile.locale,
    timezone: profile.timezone,
  }).regional.weekStartsOn;
  return {
    fullName: profile.fullName,
    timezone: profile.timezone,
    locale: profile.locale,
    weekStartsOn,
    activeModules: profile.userModules
      .filter((row) => row.isEnabled)
      .map((row) => row.slug)
      .sort(),
    lastSeenReleaseVersion: profile.lastSeenReleaseVersion,
  };
}

async function findProfile({
  users,
  userId,
}: {
  users: UsersService;
  userId: string;
}): Promise<{
  fullName: string;
  timezone: string;
  locale: string;
  preferences: unknown;
  lastSeenReleaseVersion: string | null;
  userModules: ReadonlyArray<{ slug: string; isEnabled: boolean }>;
} | null> {
  try {
    return await users.findById(userId);
  } catch (error) {
    if (error instanceof NotFoundException) {
      return null;
    }
    throw error;
  }
}
