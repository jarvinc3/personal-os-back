import { asJsonObject, type JsonObject } from '@personal-os/contracts';

type NotificationViewSource = {
  id: string;
  type: string;
  channel: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: Date;
};

export const NOTIFICATION_VIEW_PROPERTIES: Record<string, JsonObject> = {
  notificationId: { type: 'string' },
  type: { type: 'string' },
  channel: { type: 'string' },
  title: { type: 'string' },
  body: { type: 'string' },
  isRead: { type: 'boolean' },
  createdAt: { type: 'string' },
};

export function notificationView(row: NotificationViewSource): JsonObject {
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

export function validateNotificationView(value: unknown): JsonObject {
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
