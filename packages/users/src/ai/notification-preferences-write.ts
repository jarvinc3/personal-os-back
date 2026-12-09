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
import type { ParsedUserPreferences } from '../domain/defaults/global-preferences-defaults';
import { parseUserPreferences } from '../domain/parse-user-preferences';
import { isIanaTimeZone } from '../domain/timezone';
import type { UpdateProfileDto } from '../presentation/dto/update-profile.dto';
import { usersActionInput } from './users-ai-input';

const CLOCK_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const CHANNELS_INPUT = z
  .object({
    push: z.boolean().describe('Avisos al teléfono.').optional(),
    email: z.boolean().describe('Avisos por correo.').optional(),
    inApp: z.boolean().describe('Avisos dentro de la app.').optional(),
  })
  .strict();

const QUIET_HOURS_INPUT = z
  .object({
    enabled: z.boolean().describe('Activa o apaga el silencio.').optional(),
    start: z
      .string()
      .regex(CLOCK_PATTERN)
      .describe('Hora de inicio en formato HH:mm.')
      .optional(),
    end: z
      .string()
      .regex(CLOCK_PATTERN)
      .describe('Hora de fin en formato HH:mm.')
      .optional(),
    timezone: z
      .string()
      .refine(isIanaTimeZone, 'Zona horaria IANA desconocida')
      .nullable()
      .describe('Zona del silencio; null usa la del perfil.')
      .optional(),
  })
  .strict();

const UPDATE_INPUT = z
  .object({
    channels: CHANNELS_INPUT.optional(),
    quietHours: QUIET_HOURS_INPUT.optional(),
  })
  .strict()
  .refine(
    hasNotificationChange,
    'Indica al menos una preferencia de notificaciones',
  );

const CHANNELS_PROPERTIES: Record<string, JsonObject> = {
  push: { type: 'boolean' },
  email: { type: 'boolean' },
  inApp: { type: 'boolean' },
};

const QUIET_HOURS_PROPERTIES: Record<string, JsonObject> = {
  enabled: { type: 'boolean' },
  start: { type: 'string' },
  end: { type: 'string' },
  timezone: { type: ['string', 'null'] },
};

const PREFERENCES_PROPERTIES: Record<string, JsonObject> = {
  channels: {
    type: 'object',
    properties: { ...CHANNELS_PROPERTIES },
    required: Object.keys(CHANNELS_PROPERTIES),
    additionalProperties: false,
  },
  quietHours: {
    type: 'object',
    properties: { ...QUIET_HOURS_PROPERTIES },
    required: Object.keys(QUIET_HOURS_PROPERTIES),
    additionalProperties: false,
  },
};

const RESULT_PROPERTIES: Record<string, JsonObject> = {
  ...PREFERENCES_PROPERTIES,
  previous: {
    type: 'object',
    properties: { ...PREFERENCES_PROPERTIES },
    required: [],
    additionalProperties: false,
  },
};

export function notificationPreferencesDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'notification_preferences_update',
    moduleSlug: ACCOUNT_SCOPE_MODULE_SLUG,
    title: 'Cambiar mis preferencias de notificaciones',
    version: 1,
    description:
      'Cambia por dónde te llegan los avisos —teléfono, correo o dentro de la app— y el horario de silencio. Cambia solo lo que indiques y se deshace devolviendo los valores anteriores. Los avisos de cada módulo se ajustan con los ajustes de ese módulo.',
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
        !asJsonObject(output.channels) ||
        !asJsonObject(output.quietHours)
      ) {
        throw new Error('Notification preferences output is invalid');
      }
      return output;
    },
  });
}

export async function executeNotificationPreferencesUpdate({
  users,
  userId,
  args,
}: {
  users: UsersService;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPDATE_INPUT.parse(args);
  const current = await users.findById(userId);
  const updated = await users.updateProfile(userId, {
    preferences: { notifications: input },
  });
  return {
    ...notificationPreferencesView(updated),
    previous: notificationPreferencesView(current),
  };
}

function notificationPreferencesView(profile: {
  preferences: unknown;
  locale: string;
  timezone: string;
}): JsonObject {
  const notifications = parseUserPreferences(profile.preferences, {
    locale: profile.locale,
    timezone: profile.timezone,
  }).notifications;
  return {
    channels: { ...notifications.channels },
    quietHours: { ...notifications.quietHours },
  };
}

/** Si el usuario tocó al menos una preferencia. */
function hasNotificationChange(input: {
  channels?: Record<string, unknown>;
  quietHours?: Record<string, unknown>;
}): boolean {
  return [input.channels, input.quietHours].some(
    (group) =>
      group !== undefined &&
      Object.values(group).some((value) => value !== undefined),
  );
}

type StoredPreferences = {
  applied: ParsedUserPreferences['notifications'];
  previous: ParsedUserPreferences['notifications'];
};

function storedPreferences({
  appliedResult,
}: AiActionUndoInput): StoredPreferences {
  const applied = asJsonObject(appliedResult) ?? {};
  const appliedNotifications = readNotifications(applied);
  const previousNotifications = readNotifications(
    asJsonObject(applied.previous),
  );
  if (!appliedNotifications || !previousNotifications) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no notification preferences',
      {},
    );
  }
  return { applied: appliedNotifications, previous: previousNotifications };
}

/** Las siete preferencias, o `null` si el resultado guardado está incompleto. */
function readNotifications(
  value: JsonObject | null,
): ParsedUserPreferences['notifications'] | null {
  const channels = asJsonObject(value?.channels);
  const quietHours = asJsonObject(value?.quietHours);
  if (!channels || !quietHours) {
    return null;
  }
  const { push, email, inApp } = channels;
  const { enabled, start, end, timezone } = quietHours;
  if (
    typeof push !== 'boolean' ||
    typeof email !== 'boolean' ||
    typeof inApp !== 'boolean' ||
    typeof enabled !== 'boolean' ||
    typeof start !== 'string' ||
    typeof end !== 'string' ||
    !(typeof timezone === 'string' || timezone === null)
  ) {
    return null;
  }
  return {
    channels: { push, email, inApp },
    quietHours: { enabled, start, end, timezone },
  };
}

export function notificationPreferencesUndoCheck({
  users,
}: {
  users: UsersService;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedPreferences(input);
    const current = await findProfile({ users, userId: ctx.userId });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const resolved = resolvedNotifications(current);
    return sameNotifications(resolved, stored.applied)
      ? null
      : 'UNDO_TARGET_CHANGED';
  };
}

export function notificationPreferencesUndo({
  users,
}: {
  users: UsersService;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedPreferences(input);
    const command: UpdateProfileDto = {
      preferences: { notifications: stored.previous },
    };
    const updated = await users.updateProfile(ctx.userId, command);
    return notificationPreferencesView(updated);
  };
}

function resolvedNotifications(profile: {
  preferences: unknown;
  locale: string;
  timezone: string;
}): ParsedUserPreferences['notifications'] {
  return parseUserPreferences(profile.preferences, {
    locale: profile.locale,
    timezone: profile.timezone,
  }).notifications;
}

function sameNotifications(
  current: ParsedUserPreferences['notifications'],
  expected: ParsedUserPreferences['notifications'],
): boolean {
  return (
    current.channels.push === expected.channels.push &&
    current.channels.email === expected.channels.email &&
    current.channels.inApp === expected.channels.inApp &&
    current.quietHours.enabled === expected.quietHours.enabled &&
    current.quietHours.start === expected.quietHours.start &&
    current.quietHours.end === expected.quietHours.end &&
    current.quietHours.timezone === expected.quietHours.timezone
  );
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
