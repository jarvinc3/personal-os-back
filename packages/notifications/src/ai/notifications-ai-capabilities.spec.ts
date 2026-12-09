import type { AiExecutionContext } from '@personal-os/contracts';
import type { NotificationsService } from '../application/notifications.service';
import { NotificationsAiCapabilities } from './notifications-ai-capabilities';

const CONTEXT: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

type StoredNotification = { id: string; isRead: boolean };

/** Doble de `NotificationsService` con una bandeja en memoria. */
function createFakeNotifications(notifications: StoredNotification[]) {
  const inbox = notifications;
  return {
    listUnreadNotificationIds: jest.fn((_userId: string, limit: number) => {
      const unread = inbox.filter((row) => !row.isRead).map((row) => row.id);
      return {
        ids: unread.slice(0, limit),
        hasMore: unread.length > limit,
      };
    }),
    markNotificationsRead: jest.fn(
      (_userId: string, ids: readonly string[]) => {
        let updated = 0;
        for (const row of inbox) {
          if (ids.includes(row.id) && !row.isRead) {
            row.isRead = true;
            updated += 1;
          }
        }
        return { updated };
      },
    ),
    markNotificationsUnread: jest.fn(
      (_userId: string, ids: readonly string[]) => {
        let updated = 0;
        for (const row of inbox) {
          if (ids.includes(row.id) && row.isRead) {
            row.isRead = false;
            updated += 1;
          }
        }
        return { updated };
      },
    ),
    notificationReadState: jest.fn((_userId: string, ids: readonly string[]) =>
      inbox
        .filter((row) => ids.includes(row.id))
        .map((row) => ({ id: row.id, isRead: row.isRead })),
    ),
  };
}

const NOTIFICATION_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const UNKNOWN_ID = '33333333-3333-4333-8333-333333333333';

function createProvider(
  notifications: StoredNotification[] = [
    { id: NOTIFICATION_ID, isRead: false },
    { id: OTHER_ID, isRead: false },
  ],
) {
  const fake = createFakeNotifications(notifications);
  const provider = new NotificationsAiCapabilities(
    fake as unknown as NotificationsService,
  );
  return { provider, fake, notifications };
}

function definitionOf(provider: NotificationsAiCapabilities) {
  const definition = provider
    .describe()
    .find((candidate) => candidate.id === 'notification_mark_read');
  if (!definition?.undo || !definition.undoCheck) {
    throw new Error('La capacidad no declara deshacer');
  }
  return definition;
}

describe('marcar notificaciones como leídas desde el agente', () => {
  it('declara la acción en el alcance de la cuenta, reversible y con deshacer', () => {
    const { provider } = createProvider();
    const definition = definitionOf(provider);

    expect(definition).toMatchObject({
      moduleSlug: 'account',
      effect: 'WRITE',
      actionPolicy: 'CONFIRM_REQUIRED',
      reversibility: 'REVERSIBLE',
      confirmation: 'USER_PREFERENCE',
    });
    expect(definition.title?.length).toBeGreaterThan(0);
  });

  it('marca todas las no leídas y las devuelve al deshacer', async () => {
    const { provider, notifications } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'notification_mark_read',
      {},
    )) as Record<string, unknown>;

    expect(output).toEqual({
      notificationIds: [NOTIFICATION_ID, OTHER_ID],
      updated: 2,
      hasMore: false,
    });
    expect(notifications.every((row) => row.isRead)).toBe(true);

    const { undo } = definitionOf(provider);
    await undo(CONTEXT, { payload: {}, appliedResult: output });

    expect(notifications.every((row) => !row.isRead)).toBe(true);
  });

  it('marca una sola y responde no encontrada si no es del usuario', async () => {
    const { provider, notifications } = createProvider();

    const output = (await provider.execute(CONTEXT, 'notification_mark_read', {
      notificationId: NOTIFICATION_ID,
    })) as Record<string, unknown>;

    expect(output).toEqual({
      notificationIds: [NOTIFICATION_ID],
      updated: 1,
      hasMore: false,
    });
    expect(notifications[0]?.isRead).toBe(true);
    expect(notifications[1]?.isRead).toBe(false);

    await expect(
      provider.execute(CONTEXT, 'notification_mark_read', {
        notificationId: UNKNOWN_ID,
      }),
    ).rejects.toMatchObject({ code: 'NOTIFICATION_NOT_FOUND' });
  });

  it('una notificación ya leída no deja nada que deshacer', async () => {
    const { provider } = createProvider([
      { id: NOTIFICATION_ID, isRead: true },
    ]);

    const output = (await provider.execute(CONTEXT, 'notification_mark_read', {
      notificationId: NOTIFICATION_ID,
    })) as Record<string, unknown>;

    expect(output).toEqual({
      notificationIds: [],
      updated: 0,
      hasMore: false,
    });
  });

  it('no marca más de 200 de una vez', async () => {
    const many = Array.from({ length: 201 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      isRead: false,
    }));
    const { provider, fake } = createProvider(many);

    await expect(
      provider.execute(CONTEXT, 'notification_mark_read', {}),
    ).rejects.toMatchObject({ code: 'NOTIFICATION_BATCH_TOO_LARGE' });
    expect(fake.markNotificationsRead).not.toHaveBeenCalled();
  });

  it('no deshace si alguna volvió a estar sin leer', async () => {
    const { provider, notifications } = createProvider();
    const { undoCheck } = definitionOf(provider);
    notifications[1] = { id: OTHER_ID, isRead: false };

    await expect(
      undoCheck(CONTEXT, {
        payload: {},
        appliedResult: { notificationIds: [NOTIFICATION_ID, OTHER_ID] },
      }),
    ).resolves.toBe('UNDO_TARGET_CHANGED');
  });

  it('no deshace si las notificaciones ya no existen', async () => {
    const { provider } = createProvider();
    const { undoCheck } = definitionOf(provider);

    await expect(
      undoCheck(CONTEXT, {
        payload: {},
        appliedResult: { notificationIds: [UNKNOWN_ID] },
      }),
    ).resolves.toBe('UNDO_TARGET_MISSING');
  });
});
