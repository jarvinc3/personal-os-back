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
import { WEEK_STARTS_ON_VALUES } from '../domain/defaults/global-preferences-defaults';
import { parseUserPreferences } from '../domain/parse-user-preferences';
import type { UpdateProfileDto } from '../presentation/dto/update-profile.dto';
import { usersActionInput } from './users-ai-input';

const WEEK_START_VALUES = WEEK_STARTS_ON_VALUES.map((value) =>
  z.literal(value),
);

const UPDATE_INPUT = z
  .object({
    weekStartsOn: z
      .union(WEEK_START_VALUES)
      .describe('0 domingo, 1 lunes o 6 sábado.'),
  })
  .strict();

const RESULT_PROPERTIES: Record<string, JsonObject> = {
  weekStartsOn: { type: 'number' },
  previousWeekStartsOn: { type: 'number' },
};

export function userWeekStartUpdateDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'user_week_start_update',
    moduleSlug: ACCOUNT_SCOPE_MODULE_SLUG,
    title: 'Elegir el inicio de semana',
    version: 1,
    description:
      'Elige en qué día empieza la semana en los calendarios y las vistas de periodo. Se deshace devolviendo el día que tenía antes.',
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
        typeof output.weekStartsOn !== 'number' ||
        typeof output.previousWeekStartsOn !== 'number'
      ) {
        throw new Error('User week start output is invalid');
      }
      return output;
    },
  });
}

export async function executeUserWeekStartUpdate({
  users,
  userId,
  args,
}: {
  users: UsersService;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { weekStartsOn } = UPDATE_INPUT.parse(args);
  const current = await users.findById(userId);
  const updated = await users.updateProfile(
    userId,
    weekStartCommand(weekStartsOn),
  );
  return {
    weekStartsOn: resolvedWeekStartsOn(updated),
    previousWeekStartsOn: resolvedWeekStartsOn(current),
  };
}

/** El día guardado manda; sin él, el que dicta el idioma del perfil. */
function resolvedWeekStartsOn(profile: {
  preferences: unknown;
  locale: string;
  timezone: string;
}): number {
  return parseUserPreferences(profile.preferences, {
    locale: profile.locale,
    timezone: profile.timezone,
  }).regional.weekStartsOn;
}

function weekStartCommand(weekStartsOn: number): UpdateProfileDto {
  return { preferences: { regional: { weekStartsOn } } };
}

function storedWeekStart({ payload, appliedResult }: AiActionUndoInput): {
  weekStartsOn: number;
  previous: number;
} {
  const applied = asJsonObject(appliedResult) ?? {};
  // El día anterior lo deja el resultado; el payload solo trae el nuevo.
  const previous = applied.previousWeekStartsOn;
  const weekStartsOn = applied.weekStartsOn ?? payload.weekStartsOn;
  if (typeof previous !== 'number' || typeof weekStartsOn !== 'number') {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no week start values',
      {},
    );
  }
  return { weekStartsOn, previous };
}

export function userWeekStartUndoCheck({
  users,
}: {
  users: UsersService;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedWeekStart(input);
    const current = await findProfile({ users, userId: ctx.userId });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    return resolvedWeekStartsOn(current) === stored.weekStartsOn
      ? null
      : 'UNDO_TARGET_CHANGED';
  };
}

export function userWeekStartUndo({
  users,
}: {
  users: UsersService;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedWeekStart(input);
    await users.updateProfile(ctx.userId, weekStartCommand(stored.previous));
    return { weekStartsOn: stored.previous };
  };
}

async function findProfile({
  users,
  userId,
}: {
  users: UsersService;
  userId: string;
}): Promise<{
  preferences: unknown;
  locale: string;
  timezone: string;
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
