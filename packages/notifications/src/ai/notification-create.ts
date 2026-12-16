import {
  ACCOUNT_SCOPE_MODULE_SLUG,
  AiCapabilityError,
  asJsonObject,
  defineAiAction,
  type AiActionHandler,
  type AiActionPreview,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { NotificationsService } from '../application/notifications.service';
import { notificationsActionInput } from './notifications-ai-input';

const CHANNELS = ['IN_APP', 'PUSH', 'EMAIL'] as const;

const CREATE_INPUT = z
  .object({
    type: z
      .string()
      .max(120)
      .describe('Tipo del aviso, por ejemplo recordatorio.'),
    channel: z
      .enum(CHANNELS)
      .describe('Canal del aviso; IN_APP lo deja en tu bandeja.'),
    title: z.string().max(200).describe('Título del aviso.'),
    body: z.string().describe('Texto del aviso que se guardará.'),
    data: z
      .record(z.string(), z.unknown())
      .describe('Datos extra opcionales; normalmente no hacen falta.')
      .optional(),
  })
  .strict();

const RESULT_PROPERTIES: Record<string, JsonObject> = {
  notificationId: { type: 'string' },
  type: { type: 'string' },
  channel: { type: 'string' },
  title: { type: 'string' },
  body: { type: 'string' },
  isRead: { type: 'boolean' },
  createdAt: { type: 'string' },
};

export function notificationCreateDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'notification_create',
    moduleSlug: ACCOUNT_SCOPE_MODULE_SLUG,
    title: 'Crear un aviso para mí',
    version: 1,
    description:
      'Crea una notificación para el usuario autenticado; nunca para otra cuenta. Aplica las preferencias de notificaciones y se deshace borrando el aviso creado.',
    input: notificationsActionInput(CREATE_INPUT),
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
    preview: (_ctx, args) => Promise.resolve(notificationCreatePreview(args)),
    validateOutput(value) {
      const output = asJsonObject(value);
      if (
        !output ||
        typeof output.notificationId !== 'string' ||
        typeof output.title !== 'string' ||
        typeof output.body !== 'string' ||
        typeof output.isRead !== 'boolean' ||
        typeof output.createdAt !== 'string'
      ) {
        throw new Error('Notification create output is invalid');
      }
      return output;
    },
  });
}

function notificationCreatePreview(args: unknown): AiActionPreview {
  const input = CREATE_INPUT.parse(args);
  return {
    summary: 'Crear un aviso en tus notificaciones',
    total: 1,
    examples: [
      { label: 'Título', detail: input.title },
      { label: 'Texto', detail: input.body },
    ],
    warnings: [],
  };
}

export async function executeNotificationCreate({
  notifications,
  userId,
  args,
}: {
  notifications: NotificationsService;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = CREATE_INPUT.parse(args);
  const created = await notifications.create(userId, input);
  if (!created) {
    throw new AiCapabilityError(
      'NOTIFICATION_NOT_CREATED',
      'Las preferencias actuales no permiten crear el aviso por ese canal',
      { channel: input.channel },
    );
  }
  return {
    notificationId: created.id,
    type: created.type,
    channel: created.channel,
    title: created.title,
    body: created.body,
    isRead: created.isRead,
    createdAt: created.createdAt.toISOString(),
  };
}

type StoredNotificationCreate = {
  notificationId: string;
  isRead: boolean;
};

function storedNotificationCreate({
  appliedResult,
}: AiActionUndoInput): StoredNotificationCreate {
  const applied = asJsonObject(appliedResult) ?? {};
  if (
    typeof applied.notificationId !== 'string' ||
    typeof applied.isRead !== 'boolean'
  ) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no created notification',
      {},
    );
  }
  return {
    notificationId: applied.notificationId,
    isRead: applied.isRead,
  };
}

/** Deshacer solo procede si la notificación sigue existiendo y sin cambios. */
export function notificationCreateUndoCheck({
  notifications,
}: {
  notifications: NotificationsService;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedNotificationCreate(input);
    const [state] = await notifications.notificationReadState(ctx.userId, [
      stored.notificationId,
    ]);
    if (!state) {
      return 'UNDO_TARGET_MISSING';
    }
    return state.isRead === stored.isRead ? null : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa: borra la notificación que creó la acción. */
export function notificationCreateUndo({
  notifications,
}: {
  notifications: NotificationsService;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedNotificationCreate(input);
    const { deleted } = await notifications.deleteNotification(
      ctx.userId,
      stored.notificationId,
    );
    return { notificationId: stored.notificationId, deleted };
  };
}
