import type { AiExecutionContext } from '@personal-os/contracts';
import type { NotificationsService } from '../application/notifications.service';
import { NotificationsAiCapabilities } from './notifications-ai-capabilities';

const CONTEXT: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

const CREATED_AT = new Date('2026-12-16T12:00:00.000Z');

type StoredNotification = {
  id: string;
  userId?: string;
  isRead: boolean;
  type?: string;
  channel?: string;
  title?: string;
  body?: string;
  createdAt?: Date;
};

/** Doble de `NotificationsService` con una bandeja en memoria. */
function createFakeNotifications(
  notifications: StoredNotification[] = [
    { id: '11111111-1111-4111-8111-111111111111', isRead: false },
    { id: '22222222-2222-4222-8222-222222222222', isRead: false },
  ],
) {
  const inbox = notifications;
  let sequence = 0;
  return {
    list: jest.fn(
      (
        userId: string,
        query: {
          limit?: number;
          channel?: string;
          unreadOnly?: boolean;
        },
      ) => {
        const rows = inbox
          .filter((row) => row.userId === userId)
          .filter((row) => row.channel === (query.channel ?? 'IN_APP'))
          .filter((row) => !query.unreadOnly || !row.isRead);
        const limit = query.limit ?? 20;
        const items = rows.slice(0, limit);
        return {
          items,
          nextCursor: rows.length > limit ? 'next-page' : null,
          hasMore: rows.length > limit,
        };
      },
    ),
    unreadCount: jest.fn((userId: string) => ({
      count: inbox.filter(
        (row) =>
          row.userId === userId && row.channel === 'IN_APP' && !row.isRead,
      ).length,
    })),
    create: jest.fn(
      (
        userId: string,
        dto: {
          type: string;
          channel: string;
          title: string;
          body: string;
          data?: Record<string, unknown>;
        },
      ): StoredNotification | null => {
        sequence += 1;
        const created = {
          id: `created-${sequence}`,
          userId,
          isRead: false,
          type: dto.type,
          channel: dto.channel,
          title: dto.title,
          body: dto.body,
          data: dto.data ?? {},
          scheduledAt: null,
          sentAt: null,
          createdAt: CREATED_AT,
        };
        inbox.push(created);
        return created;
      },
    ),
    deleteNotification: jest.fn((userId: string, notificationId: string) => {
      const index = inbox.findIndex(
        (row) => row.userId === userId && row.id === notificationId,
      );
      if (index === -1) {
        return { deleted: false };
      }
      inbox.splice(index, 1);
      return { deleted: true };
    }),
    listUnreadNotificationIds: jest.fn((userId: string, limit: number) => {
      const unread = inbox
        .filter(
          (row) =>
            row.userId === userId && row.channel === 'IN_APP' && !row.isRead,
        )
        .map((row) => row.id);
      return {
        ids: unread.slice(0, limit),
        hasMore: unread.length > limit,
      };
    }),
    markNotificationsRead: jest.fn((userId: string, ids: readonly string[]) => {
      let updated = 0;
      for (const row of inbox) {
        if (row.userId === userId && ids.includes(row.id) && !row.isRead) {
          row.isRead = true;
          updated += 1;
        }
      }
      return { updated };
    }),
    markNotificationsUnread: jest.fn(
      (userId: string, ids: readonly string[]) => {
        let updated = 0;
        for (const row of inbox) {
          if (row.userId === userId && ids.includes(row.id) && row.isRead) {
            row.isRead = false;
            updated += 1;
          }
        }
        return { updated };
      },
    ),
    notificationReadState: jest.fn((userId: string, ids: readonly string[]) =>
      inbox
        .filter((row) => row.userId === userId && ids.includes(row.id))
        .map((row) => ({ id: row.id, isRead: row.isRead })),
    ),
  };
}

const NOTIFICATION_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const UNKNOWN_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_USER_ID = 'user-2';

function createProvider(
  rows: StoredNotification[] = [
    { id: NOTIFICATION_ID, isRead: false },
    { id: OTHER_ID, isRead: false },
  ],
) {
  const notifications = rows.map((row) => ({
    userId: 'user-1',
    type: 'reminder',
    channel: 'IN_APP',
    title: 'Aviso',
    body: 'Texto del aviso',
    createdAt: CREATED_AT,
    ...row,
  }));
  const fake = createFakeNotifications(notifications);
  const provider = new NotificationsAiCapabilities(
    fake as unknown as NotificationsService,
  );
  return { provider, fake, notifications };
}

function definitionOf(
  provider: NotificationsAiCapabilities,
  capabilityId: string,
) {
  const definition = provider
    .describe()
    .find((candidate) => candidate.id === capabilityId);
  if (!definition) {
    throw new Error(`La capacidad ${capabilityId} no está declarada`);
  }
  return definition;
}

describe('capacidades de notificaciones para el agente', () => {
  it('declara la lista, el conteo, crear y marcar leídas en el alcance de la cuenta', () => {
    const { provider } = createProvider();

    expect(
      provider.describe().map((definition) => ({
        id: definition.id,
        moduleSlug: definition.moduleSlug,
        effect: definition.effect,
        reversibility: definition.reversibility,
        confirmation: definition.confirmation,
      })),
    ).toEqual([
      {
        id: 'notification_list',
        moduleSlug: 'account',
        effect: 'READ',
        reversibility: undefined,
        confirmation: undefined,
      },
      {
        id: 'notification_unread_count',
        moduleSlug: 'account',
        effect: 'READ',
        reversibility: undefined,
        confirmation: undefined,
      },
      {
        id: 'notification_create',
        moduleSlug: 'account',
        effect: 'WRITE',
        reversibility: 'REVERSIBLE',
        confirmation: 'USER_PREFERENCE',
      },
      {
        id: 'notification_mark_read',
        moduleSlug: 'account',
        effect: 'WRITE',
        reversibility: 'REVERSIBLE',
        confirmation: 'USER_PREFERENCE',
      },
    ]);
    for (const definition of provider.describe()) {
      expect(definition.title?.length).toBeGreaterThan(0);
    }
  });

  it('lista solo las notificaciones propias, paginadas y sin campos internos', async () => {
    const { provider, fake } = createProvider([
      {
        id: NOTIFICATION_ID,
        isRead: false,
        title: 'Recordar cita',
        body: 'Mañana a las 10',
      },
      { id: OTHER_ID, isRead: false },
      {
        id: UNKNOWN_ID,
        userId: OTHER_USER_ID,
        isRead: false,
        title: 'Ajeno',
        body: 'No debe verse',
      },
    ]);

    const output = (await provider.execute(CONTEXT, 'notification_list', {
      limit: 1,
    })) as Record<string, unknown>;

    expect(output).toMatchObject({
      items: [
        {
          notificationId: NOTIFICATION_ID,
          title: 'Recordar cita',
          body: 'Mañana a las 10',
          isRead: false,
          createdAt: CREATED_AT.toISOString(),
        },
      ],
      nextCursor: 'next-page',
      hasMore: true,
    });
    expect((output.items as Record<string, unknown>[])[0]).not.toHaveProperty(
      'userId',
    );
    expect(fake.list).toHaveBeenCalledWith('user-1', { limit: 1 });
  });

  it('filtra las no leídas y respeta el canal pedido', async () => {
    const { provider } = createProvider([
      { id: NOTIFICATION_ID, isRead: true },
      { id: OTHER_ID, isRead: false },
      { id: UNKNOWN_ID, isRead: false, channel: 'EMAIL' },
    ]);

    const unread = (await provider.execute(CONTEXT, 'notification_list', {
      unreadOnly: true,
    })) as Record<string, unknown>;

    expect(
      (unread.items as { notificationId: string }[]).map(
        (item) => item.notificationId,
      ),
    ).toEqual([OTHER_ID]);

    const emails = (await provider.execute(CONTEXT, 'notification_list', {
      channel: 'EMAIL',
    })) as Record<string, unknown>;

    expect(
      (emails.items as { notificationId: string }[]).map(
        (item) => item.notificationId,
      ),
    ).toEqual([UNKNOWN_ID]);
  });

  it('cuenta solo las no leídas propias de la bandeja', async () => {
    const { provider } = createProvider([
      { id: NOTIFICATION_ID, isRead: false },
      { id: OTHER_ID, isRead: false },
      { id: UNKNOWN_ID, isRead: true },
      {
        id: '44444444-4444-4444-8444-444444444444',
        userId: OTHER_USER_ID,
        isRead: false,
      },
      {
        id: '55555555-5555-4555-8555-555555555555',
        channel: 'PUSH',
        isRead: false,
      },
    ]);

    await expect(
      provider.execute(CONTEXT, 'notification_unread_count', {}),
    ).resolves.toEqual({ count: 2 });
  });

  it('crea un aviso para el usuario con vista previa y lo borra al deshacer', async () => {
    const { provider, fake } = createProvider();

    const definition = definitionOf(provider, 'notification_create');
    const preview = await definition.preview?.(CONTEXT, {
      type: 'reminder',
      channel: 'IN_APP',
      title: 'Recordar cita',
      body: 'Mañana a las 10',
    });
    expect(preview).toMatchObject({
      summary: 'Crear un aviso en tus notificaciones',
      total: 1,
      examples: [
        { label: 'Título', detail: 'Recordar cita' },
        { label: 'Texto', detail: 'Mañana a las 10' },
      ],
      warnings: [],
    });

    const output = (await provider.execute(CONTEXT, 'notification_create', {
      type: 'reminder',
      channel: 'IN_APP',
      title: 'Recordar cita',
      body: 'Mañana a las 10',
    })) as Record<string, unknown>;

    expect(output).toMatchObject({
      notificationId: 'created-1',
      type: 'reminder',
      channel: 'IN_APP',
      title: 'Recordar cita',
      body: 'Mañana a las 10',
      isRead: false,
      createdAt: CREATED_AT.toISOString(),
    });
    expect(fake.create).toHaveBeenCalledWith('user-1', {
      type: 'reminder',
      channel: 'IN_APP',
      title: 'Recordar cita',
      body: 'Mañana a las 10',
    });

    const { undo, undoCheck } = definition;
    if (!undo || !undoCheck) {
      throw new Error('notification_create no declara deshacer');
    }
    await expect(
      undoCheck(CONTEXT, {
        payload: { title: 'Recordar cita' },
        appliedResult: output,
      }),
    ).resolves.toBeNull();

    await undo(CONTEXT, {
      payload: { title: 'Recordar cita' },
      appliedResult: output,
    });
    expect(fake.deleteNotification).toHaveBeenCalledWith('user-1', 'created-1');
  });

  it('no crea el aviso si la policy de notificaciones lo impide', async () => {
    const { provider, fake } = createProvider();
    fake.create.mockReturnValueOnce(null);

    await expect(
      provider.execute(CONTEXT, 'notification_create', {
        type: 'reminder',
        channel: 'EMAIL',
        title: 'Recordar cita',
        body: 'Mañana a las 10',
      }),
    ).rejects.toMatchObject({ code: 'NOTIFICATION_NOT_CREATED' });
  });

  it('no deshace crear si el aviso cambió o ya no existe', async () => {
    const { provider } = createProvider();
    const { undoCheck } = definitionOf(provider, 'notification_create');
    if (!undoCheck) {
      throw new Error('notification_create no declara comprobación');
    }

    await expect(
      undoCheck(CONTEXT, {
        payload: {},
        appliedResult: { notificationId: UNKNOWN_ID, isRead: false },
      }),
    ).resolves.toBe('UNDO_TARGET_MISSING');

    await expect(
      undoCheck(CONTEXT, {
        payload: {},
        appliedResult: { notificationId: NOTIFICATION_ID, isRead: true },
      }),
    ).resolves.toBe('UNDO_TARGET_CHANGED');
  });

  it('rechaza un aviso de otra cuenta por el campo userId', async () => {
    const { provider, fake } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'notification_create', {
        type: 'reminder',
        channel: 'IN_APP',
        title: 'Ajeno',
        body: 'No',
        userId: OTHER_USER_ID,
      }),
    ).rejects.toThrow();
    expect(fake.create).not.toHaveBeenCalled();
  });
});

describe('marcar notificaciones como leídas desde el agente', () => {
  it('declara la acción en el alcance de la cuenta, reversible y con deshacer', () => {
    const { provider } = createProvider();
    const definition = definitionOf(provider, 'notification_mark_read');

    expect(definition).toMatchObject({
      moduleSlug: 'account',
      effect: 'WRITE',
      actionPolicy: 'CONFIRM_REQUIRED',
      reversibility: 'REVERSIBLE',
      confirmation: 'USER_PREFERENCE',
    });
    expect(definition.title?.length).toBeGreaterThan(0);
    expect(definition.undo).toBeInstanceOf(Function);
    expect(definition.undoCheck).toBeInstanceOf(Function);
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

    const { undo } = definitionOf(provider, 'notification_mark_read');
    if (!undo) {
      throw new Error('notification_mark_read no declara deshacer');
    }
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
    const { undoCheck } = definitionOf(provider, 'notification_mark_read');
    if (!undoCheck) {
      throw new Error('notification_mark_read no declara comprobación');
    }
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
    const { undoCheck } = definitionOf(provider, 'notification_mark_read');
    if (!undoCheck) {
      throw new Error('notification_mark_read no declara comprobación');
    }

    await expect(
      undoCheck(CONTEXT, {
        payload: {},
        appliedResult: { notificationIds: [UNKNOWN_ID] },
      }),
    ).resolves.toBe('UNDO_TARGET_MISSING');
  });
});
