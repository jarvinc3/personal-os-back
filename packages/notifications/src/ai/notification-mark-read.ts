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
import type { NotificationsService } from '../application/notifications.service';

/** Un solo turno no marca una bandeja entera: el tope deja deshacer exacto. */
const MAX_MARKED_READ = 200;

const MARK_INPUT = z
  .object({
    notificationId: z
      .string()
      .uuid()
      .describe(
        'Notificación concreta; si se omite, marca todas las no leídas.',
      )
      .optional(),
  })
  .strict();

const RESULT_PROPERTIES: Record<string, JsonObject> = {
  notificationIds: { type: 'array', items: { type: 'string' } },
  updated: { type: 'number' },
  hasMore: { type: 'boolean' },
};

export function notificationMarkReadDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'notification_mark_read',
    moduleSlug: ACCOUNT_SCOPE_MODULE_SLUG,
    title: 'Marcar notificaciones como leídas',
    version: 1,
    description:
      'Marca como leídas una notificación o todas las que están sin leer, hasta 200 por vez. Se deshace devolviendo a no leídas exactamente las que cambió.',
    input: notificationsActionInput(MARK_INPUT),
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
        !Array.isArray(output.notificationIds) ||
        typeof output.updated !== 'number'
      ) {
        throw new Error('Notification mark read output is invalid');
      }
      return output;
    },
  });
}

export async function executeNotificationMarkRead({
  notifications,
  userId,
  args,
}: {
  notifications: NotificationsService;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = MARK_INPUT.parse(args);
  if (input.notificationId) {
    return markOne({
      notifications,
      userId,
      notificationId: input.notificationId,
    });
  }
  const pending = await notifications.listUnreadNotificationIds(
    userId,
    MAX_MARKED_READ + 1,
  );
  if (pending.ids.length > MAX_MARKED_READ) {
    throw new AiCapabilityError(
      'NOTIFICATION_BATCH_TOO_LARGE',
      `Hay más de ${MAX_MARKED_READ} notificaciones sin leer`,
      { max: MAX_MARKED_READ },
    );
  }
  const marked = await notifications.markNotificationsRead(userId, pending.ids);
  return {
    notificationIds: pending.ids,
    updated: marked.updated,
    hasMore: false,
  };
}

/** Una sola notificación: si ya estaba leída, no hay nada que deshacer. */
async function markOne({
  notifications,
  userId,
  notificationId,
}: {
  notifications: NotificationsService;
  userId: string;
  notificationId: string;
}): Promise<JsonObject> {
  const [state] = await notifications.notificationReadState(userId, [
    notificationId,
  ]);
  if (!state) {
    throw new AiCapabilityError(
      'NOTIFICATION_NOT_FOUND',
      'Notification not found',
      { notificationId },
    );
  }
  if (state.isRead) {
    return { notificationIds: [], updated: 0, hasMore: false };
  }
  const marked = await notifications.markNotificationsRead(userId, [
    notificationId,
  ]);
  return {
    notificationIds: [notificationId],
    updated: marked.updated,
    hasMore: false,
  };
}

function storedNotificationIds({ appliedResult }: AiActionUndoInput): string[] {
  const applied = asJsonObject(appliedResult);
  const ids = applied?.notificationIds;
  if (!Array.isArray(ids)) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no notifications',
      {},
    );
  }
  return ids.filter((id): id is string => typeof id === 'string');
}

/** Deshacer solo procede si las notificaciones siguen leídas. */
export function notificationMarkReadUndoCheck({
  notifications,
}: {
  notifications: NotificationsService;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const ids = storedNotificationIds(input);
    if (ids.length === 0) {
      return null;
    }
    const states = await notifications.notificationReadState(ctx.userId, ids);
    if (states.length === 0) {
      return 'UNDO_TARGET_MISSING';
    }
    return states.every((state) => state.isRead) ? null : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa: las que la acción marcó vuelven a no leídas. */
export function notificationMarkReadUndo({
  notifications,
}: {
  notifications: NotificationsService;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const ids = storedNotificationIds(input);
    const restored = await notifications.markNotificationsUnread(
      ctx.userId,
      ids,
    );
    return { notificationIds: ids, updated: restored.updated, isRead: false };
  };
}

/** El esquema zod da el JSON del modelo y la validación de la entrada. */
function notificationsActionInput(schema: z.ZodType): {
  jsonSchema: JsonObject;
  parse(value: unknown): JsonObject;
} {
  const jsonSchema = z.toJSONSchema(schema, {
    unrepresentable: 'any',
  }) as JsonObject;
  delete jsonSchema.$schema;

  return {
    jsonSchema,
    parse: (value: unknown) => schema.parse(value) as JsonObject,
  };
}
