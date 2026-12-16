import {
  ACCOUNT_SCOPE_MODULE_SLUG,
  asJsonObject,
  defineAiAction,
  type AiActionHandler,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT } from '@personal-os/core';
import { z } from 'zod';
import type { NotificationsService } from '../application/notifications.service';
import { notificationsActionInput } from './notifications-ai-input';

const CHANNELS = ['IN_APP', 'PUSH', 'EMAIL'] as const;

const LIST_INPUT = z
  .object({
    cursor: z
      .string()
      .describe('Cursor opaco que devolvió la página anterior.')
      .optional(),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE_LIMIT)
      .describe(`Notificaciones por página; ${DEFAULT_PAGE_LIMIT} por defecto.`)
      .optional(),
    channel: z
      .enum(CHANNELS)
      .describe('Canal; por defecto IN_APP, la bandeja.')
      .optional(),
    unreadOnly: z
      .boolean()
      .describe('true devuelve solo las que siguen sin leer.')
      .optional(),
  })
  .strict();

const COUNT_INPUT = z.object({}).strict();

const NULLABLE_STRING: JsonObject = { type: ['string', 'null'] };

const NOTIFICATION_VIEW_PROPERTIES: Record<string, JsonObject> = {
  notificationId: { type: 'string' },
  type: { type: 'string' },
  channel: { type: 'string' },
  title: { type: 'string' },
  body: { type: 'string' },
  isRead: { type: 'boolean' },
  createdAt: { type: 'string' },
};

const LIST_PROPERTIES: Record<string, JsonObject> = {
  items: {
    type: 'array',
    items: {
      type: 'object',
      properties: { ...NOTIFICATION_VIEW_PROPERTIES },
      required: Object.keys(NOTIFICATION_VIEW_PROPERTIES),
      additionalProperties: false,
    },
  },
  nextCursor: NULLABLE_STRING,
  hasMore: { type: 'boolean' },
};

const COUNT_PROPERTIES: Record<string, JsonObject> = {
  count: { type: 'number' },
};

type NotificationRow = Awaited<
  ReturnType<NotificationsService['list']>
>['items'][number];

export function notificationListDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'notification_list',
    moduleSlug: ACCOUNT_SCOPE_MODULE_SLUG,
    title: 'Listar mis notificaciones',
    version: 1,
    description:
      'Devuelve tus notificaciones paginadas, siempre de tu propia cuenta. Por defecto muestra la bandeja IN_APP; puedes filtrar las no leídas y continuar con el cursor de la página anterior.',
    input: notificationsActionInput(LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...LIST_PROPERTIES },
      required: Object.keys(LIST_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asJsonObject(value);
      if (!output || !Array.isArray(output.items)) {
        throw new Error('Notification list output is invalid');
      }
      output.items.forEach(validateNotificationView);
      return output;
    },
  });
}

export function notificationUnreadCountDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'notification_unread_count',
    moduleSlug: ACCOUNT_SCOPE_MODULE_SLUG,
    title: 'Contar notificaciones sin leer',
    version: 1,
    description:
      'Devuelve cuántas notificaciones de la bandeja IN_APP tienes sin leer. No pide confirmación.',
    input: notificationsActionInput(COUNT_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...COUNT_PROPERTIES },
      required: Object.keys(COUNT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler,
    validateOutput(value) {
      const output = asJsonObject(value);
      if (!output || typeof output.count !== 'number') {
        throw new Error('Notification unread count output is invalid');
      }
      return output;
    },
  });
}

export async function executeNotificationList({
  notifications,
  userId,
  args,
}: {
  notifications: NotificationsService;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = LIST_INPUT.parse(args);
  const page = await notifications.list(userId, {
    limit: input.limit ?? DEFAULT_PAGE_LIMIT,
    ...(input.cursor ? { cursor: input.cursor } : {}),
    ...(input.channel ? { channel: input.channel } : {}),
    ...(input.unreadOnly !== undefined ? { unreadOnly: input.unreadOnly } : {}),
  });
  return {
    items: page.items.map(notificationView),
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  };
}

export async function executeNotificationUnreadCount({
  notifications,
  userId,
}: {
  notifications: NotificationsService;
  userId: string;
}): Promise<JsonObject> {
  const { count } = await notifications.unreadCount(userId);
  return { count };
}

function notificationView(row: NotificationRow): JsonObject {
  return {
    notificationId: row.id,
    type: row.type,
    channel: row.channel,
    title: row.title,
    body: row.body,
    isRead: row.isRead,
    createdAt: row.createdAt.toISOString(),
  };
}

function validateNotificationView(value: unknown): JsonObject {
  const view = asJsonObject(value);
  if (
    !view ||
    typeof view.notificationId !== 'string' ||
    typeof view.type !== 'string' ||
    typeof view.channel !== 'string' ||
    typeof view.title !== 'string' ||
    typeof view.body !== 'string' ||
    typeof view.isRead !== 'boolean' ||
    typeof view.createdAt !== 'string'
  ) {
    throw new Error('Notification view is invalid');
  }
  return view;
}
