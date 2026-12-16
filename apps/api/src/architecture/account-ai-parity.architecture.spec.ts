import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AiAction as StoredAiAction } from '@personal-os/database';
import type {
  AiActionPolicy,
  AiCapabilityDefinition,
  AiCapabilityDescriptor,
  AiExecutionContext,
  JsonObject,
} from '@personal-os/contracts';
import { AI_ACTION_POLICY_VERSION } from '@personal-os/contracts';
import { FinanceSettingsAiCapabilities } from '@personal-os/finance';
import {
  AiActionPolicyService,
  AiActionsRepository,
  AiActionsService,
  AiCapabilityRegistry,
  aiActionArgumentDigest,
} from '@personal-os/intelligence';
import { NotificationsAiCapabilities } from '@personal-os/notifications';
import { UsersAiCapabilities } from '@personal-os/users';

const USER_ID = 'user-1';
const CONTEXT: AiExecutionContext = {
  userId: USER_ID,
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

const NOTIFICATION_ID = '11111111-1111-4111-8111-111111111111';

type ParityCase = {
  capabilityId: string;
  method: 'get' | 'post' | 'patch' | 'delete';
  path: string;
  valid: JsonObject;
  invalid: JsonObject;
};

/**
 * Una fila por capacidad nueva: su ruta REST y una entrada válida y otra
 * inválida. La ruta se comprueba contra el contrato HTTP publicado.
 */
const PARITY: readonly ParityCase[] = [
  {
    capabilityId: 'user_profile_get',
    method: 'get',
    path: '/api/users/me',
    valid: {},
    invalid: { userId: 'otro-usuario' },
  },
  {
    capabilityId: 'user_profile_update',
    method: 'patch',
    path: '/api/users/me',
    valid: { locale: 'en-US' },
    invalid: { locale: 'no es un idioma' },
  },
  {
    capabilityId: 'user_week_start_update',
    method: 'patch',
    path: '/api/users/me',
    valid: { weekStartsOn: 1 },
    invalid: { weekStartsOn: 2 },
  },
  {
    capabilityId: 'user_module_toggle',
    method: 'patch',
    path: '/api/users/me/modules/{slug}',
    valid: { slug: 'finance', isEnabled: false },
    invalid: { slug: 'finance', isEnabled: 'no' },
  },
  {
    capabilityId: 'user_module_settings_update',
    method: 'patch',
    path: '/api/users/me/modules/{slug}',
    valid: {
      slug: 'finance',
      config: { notifications: { budgetAlerts: false } },
    },
    invalid: { slug: 'finance', config: 'todo' },
  },
  {
    capabilityId: 'notification_preferences_update',
    method: 'patch',
    path: '/api/users/me',
    valid: { channels: { email: true } },
    invalid: { channels: { email: 'sí' } },
  },
  {
    capabilityId: 'notification_list',
    method: 'get',
    path: '/api/notifications',
    valid: { limit: 10, unreadOnly: true },
    invalid: { channel: 'SMS' },
  },
  {
    capabilityId: 'notification_unread_count',
    method: 'get',
    path: '/api/notifications/unread-count',
    valid: {},
    invalid: { userId: 'otro-usuario' },
  },
  {
    capabilityId: 'notification_mark_read',
    method: 'patch',
    path: '/api/notifications/{id}/read',
    valid: { notificationId: NOTIFICATION_ID },
    invalid: { notificationId: 'no-es-un-uuid' },
  },
  {
    capabilityId: 'user_release_notes_seen_mark',
    method: 'patch',
    path: '/api/users/me/release-notes-seen',
    valid: { version: '0.137.0' },
    invalid: { version: '0.137' },
  },
  {
    capabilityId: 'notification_create',
    method: 'post',
    path: '/api/notifications',
    valid: {
      type: 'reminder',
      channel: 'IN_APP',
      title: 'Recordar cita',
      body: 'Mañana a las 10',
    },
    invalid: {
      type: 'reminder',
      channel: 'SMS',
      title: 'Recordar cita',
      body: 'Mañana a las 10',
    },
  },
  {
    capabilityId: 'finance_base_currency_update',
    method: 'post',
    path: '/api/finance/base-currency',
    valid: { baseCurrency: 'USD' },
    invalid: { baseCurrency: 'dolares' },
  },
  {
    capabilityId: 'finance_exchange_rate_list',
    method: 'get',
    path: '/api/finance/exchange-rates',
    valid: { quotes: ['USD'] },
    invalid: { quotes: [] },
  },
  {
    capabilityId: 'finance_notification_preferences_update',
    method: 'patch',
    path: '/api/users/me/modules/{slug}',
    valid: { budgetAlerts: false },
    invalid: { budgetAlerts: 'apagado' },
  },
];

const REVERSIBLE_WITH_USER_PREFERENCE = [
  'user_profile_update',
  'user_week_start_update',
  'user_module_toggle',
  'user_module_settings_update',
  'notification_preferences_update',
  'user_release_notes_seen_mark',
  'notification_create',
  'notification_mark_read',
  'finance_notification_preferences_update',
];

/** Cambiar la moneda base mueve todos los totales: siempre confirma. */
const ALWAYS_CONFIRM = ['finance_base_currency_update'];

const MODULE_ROW = {
  slug: 'finance',
  isEnabled: true,
  config: { notifications: { budgetAlerts: true, weeklySummary: false } },
  enabledAt: '2026-01-01T00:00:00.000Z',
};

/** Doble de `UsersService` que aplica los cambios como el servicio real. */
function createFakeUsers() {
  const initialLastSeenReleaseVersion: string | null = '0.136.0';
  const user = {
    id: USER_ID,
    fullName: 'Jarvin Collado',
    avatarUrl: null,
    timezone: 'America/Santo_Domingo',
    locale: 'es-DO',
    preferences: {
      regional: { weekStartsOn: 1 },
      ai: { tone: 'balanced', confirmBeforeActions: true },
      notifications: {
        channels: { push: true, email: false, inApp: true },
        quietHours: { enabled: false, start: '22:00', end: '08:00' },
      },
    },
    lastSeenReleaseVersion: initialLastSeenReleaseVersion,
    userModules: [structuredClone(MODULE_ROW)],
  };
  return {
    findById: jest.fn(() => structuredClone(user)),
    updateProfile: jest.fn(
      (
        _userId: string,
        dto: {
          fullName?: string;
          timezone?: string;
          locale?: string;
          avatarUrl?: string | null;
          preferences?: JsonObject;
        },
      ) => {
        if (dto.locale !== undefined) {
          user.locale = dto.locale;
        }
        if (dto.fullName !== undefined) {
          user.fullName = dto.fullName;
        }
        if (dto.preferences !== undefined) {
          user.preferences = {
            ...user.preferences,
            ...dto.preferences,
            regional: {
              ...user.preferences.regional,
              ...(dto.preferences.regional as object),
            },
            notifications:
              dto.preferences.notifications === undefined
                ? user.preferences.notifications
                : mergeNotifications(
                    user.preferences.notifications,
                    dto.preferences.notifications as JsonObject,
                  ),
          };
        }
        return structuredClone(user);
      },
    ),
    updateModuleConfig: jest.fn(
      (
        _userId: string,
        slug: string,
        dto: { isEnabled?: boolean; config?: JsonObject },
      ) => {
        const row = user.userModules.find((entry) => entry.slug === slug);
        if (row && dto.isEnabled !== undefined) {
          row.isEnabled = dto.isEnabled;
        }
        if (row && dto.config !== undefined) {
          row.config = {
            ...row.config,
            ...dto.config,
            notifications: mergeNotifications(
              asNotifications(row.config.notifications),
              asNotifications(dto.config.notifications),
            ),
          };
        }
        return structuredClone(user);
      },
    ),
    knownModuleSlugs: jest.fn(() => [
      'finance',
      'agenda',
      'projects',
      'health',
    ]),
    markReleaseNotesSeen: jest.fn((_userId: string, version: string | null) => {
      user.lastSeenReleaseVersion = version;
    }),
  };
}

function mergeNotifications(
  current: JsonObject,
  patch: JsonObject,
): JsonObject {
  return { ...current, ...patch };
}

function asNotifications(value: unknown): JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : {};
}

const OTHER_USER_ID = 'user-2';
const OTHER_USER_NOTIFICATION_ID = '22222222-2222-4222-8222-222222222222';
const NOTIFICATION_CREATED_AT = new Date('2026-12-16T12:00:00.000Z');

type StoredNotification = {
  id: string;
  userId: string;
  type: string;
  channel: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: Date;
};

/** Doble de `NotificationsService` con una bandeja en memoria por usuario. */
function createFakeNotifications() {
  const inbox: StoredNotification[] = [
    {
      id: NOTIFICATION_ID,
      userId: USER_ID,
      type: 'reminder',
      channel: 'IN_APP',
      title: 'Recordar cita',
      body: 'Mañana a las 10',
      isRead: false,
      createdAt: NOTIFICATION_CREATED_AT,
    },
    {
      id: OTHER_USER_NOTIFICATION_ID,
      userId: OTHER_USER_ID,
      type: 'reminder',
      channel: 'IN_APP',
      title: 'Aviso ajeno',
      body: 'No debe verse',
      isRead: false,
      createdAt: NOTIFICATION_CREATED_AT,
    },
  ];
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
          items: items.map((row) => ({ ...row })),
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
        },
      ) => {
        sequence += 1;
        const created: StoredNotification = {
          id: `created-${sequence}`,
          userId,
          type: dto.type,
          channel: dto.channel,
          title: dto.title,
          body: dto.body,
          isRead: false,
          createdAt: NOTIFICATION_CREATED_AT,
        };
        inbox.push(created);
        return { ...created };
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
    listUnreadNotificationIds: jest.fn((userId: string) => ({
      ids: inbox
        .filter((row) => row.userId === userId && !row.isRead)
        .map((row) => row.id),
      hasMore: false,
    })),
    markNotificationsRead: jest.fn((userId: string, ids: string[]) => {
      let updated = 0;
      for (const row of inbox) {
        if (row.userId === userId && ids.includes(row.id) && !row.isRead) {
          row.isRead = true;
          updated += 1;
        }
      }
      return { updated };
    }),
    markNotificationsUnread: jest.fn((userId: string, ids: string[]) => {
      let updated = 0;
      for (const row of inbox) {
        if (row.userId === userId && ids.includes(row.id) && row.isRead) {
          row.isRead = false;
          updated += 1;
        }
      }
      return { updated };
    }),
    notificationReadState: jest.fn((userId: string, ids: string[]) =>
      inbox
        .filter((row) => row.userId === userId && ids.includes(row.id))
        .map((row) => ({ id: row.id, isRead: row.isRead })),
    ),
  };
}

/** Lo mínimo de la fachada de Finanzas que usan los ajustes. */
function createFakeFacade() {
  let baseCurrency = 'DOP';
  return {
    getBaseCurrency: jest.fn(() => baseCurrency),
    changeBaseCurrency: jest.fn((_userId: string, next: string) => {
      const previous = baseCurrency;
      baseCurrency = next;
      return {
        baseCurrency: next,
        previousBaseCurrency: previous,
        rebasedTransactions: 0,
        rebasedBudgets: 0,
      };
    }),
    getExchangeRates: jest.fn((base: string, quotes: string[]) => ({
      baseCurrency: base,
      date: '2026-12-09',
      rates: quotes.map((currency) => ({ currency, rate: '58.50' })),
    })),
  };
}

type FakeRepository = {
  repository: AiActionsRepository;
  rows: Map<string, StoredAiAction>;
};

function createFakeActionsRepository(): FakeRepository {
  const rows = new Map<string, StoredAiAction>();
  let sequence = 0;

  const repository = {
    create(input: Record<string, unknown>) {
      sequence += 1;
      const action = {
        id: `action-${sequence}`,
        originType: (input.originType as string | undefined) ?? 'AGENT',
        originReference: (input.originReference as string | null) ?? null,
        conversationId: (input.conversationId as string | null) ?? null,
        userId: input.userId as string,
        actionType: input.actionType as string,
        targetModule: input.targetModule as string,
        actionVersion: (input.actionVersion as number | undefined) ?? null,
        groupId: (input.groupId as string | null) ?? null,
        payload: input.payload as Record<string, unknown>,
        preview: (input.preview as Record<string, unknown> | undefined) ?? null,
        policy: input.policy as AiActionPolicy,
        policyVersion: input.policyVersion as string,
        argumentDigest: input.argumentDigest as string,
        status: (input.status as StoredAiAction['status']) ?? 'PENDING',
        result: (input.result as Record<string, unknown> | null) ?? null,
        createdAt: new Date(),
        executedAt: null,
        confirmedAt: null,
        cancelledAt: null,
        undoneAt: null,
        undoPayload: null,
      } as unknown as StoredAiAction;
      rows.set(action.id, action);
      return Promise.resolve(action);
    },
    findById(id: string, userId: string) {
      const action = rows.get(id);
      return Promise.resolve(
        action && action.userId === userId ? action : null,
      );
    },
    findClaimedForExecution(input: { id: string; userId: string }) {
      const action = rows.get(input.id);
      return Promise.resolve(
        action && action.userId === input.userId ? action : null,
      );
    },
    claimForExecution(id: string, userId: string) {
      return Promise.resolve(transition({ id, userId, status: 'RUNNING' }));
    },
    updateStatus(
      id: string,
      userId: string,
      status: StoredAiAction['status'],
      result?: Record<string, unknown>,
    ) {
      const action = rows.get(id);
      if (!action || action.userId !== userId) {
        return Promise.resolve({ count: 0 });
      }
      rows.set(id, {
        ...action,
        status,
        result: result ?? null,
      } as unknown as StoredAiAction);
      return Promise.resolve({ count: 1 });
    },
    replacePreview(input: {
      id: string;
      userId: string;
      preview: Record<string, unknown>;
    }) {
      const action = rows.get(input.id);
      if (
        !action ||
        action.userId !== input.userId ||
        action.status !== 'PENDING'
      ) {
        return Promise.resolve(null);
      }
      const refreshed = { ...action, preview: input.preview };
      rows.set(input.id, refreshed as unknown as StoredAiAction);
      return Promise.resolve(refreshed as unknown as StoredAiAction);
    },
    failPending(input: { id: string; userId: string; error: string }) {
      const action = rows.get(input.id);
      if (
        !action ||
        action.userId !== input.userId ||
        action.status !== 'PENDING'
      ) {
        return Promise.resolve(null);
      }
      const failed = {
        ...action,
        status: 'FAILED',
        result: { ok: false, error: input.error },
      } as unknown as StoredAiAction;
      rows.set(input.id, failed);
      return Promise.resolve(failed);
    },
    markUndone(input: {
      id: string;
      userId: string;
      undoPayload: Record<string, unknown>;
    }) {
      const action = rows.get(input.id);
      if (!action || action.userId !== input.userId || action.undoneAt) {
        return Promise.resolve(null);
      }
      const undone = {
        ...action,
        undoneAt: new Date(),
        undoPayload: input.undoPayload,
      } as unknown as StoredAiAction;
      rows.set(input.id, undone);
      return Promise.resolve(undone);
    },
    listForUser(userId: string) {
      return Promise.resolve(
        [...rows.values()].filter((action) => action.userId === userId),
      );
    },
  };

  function transition({
    id,
    userId,
    status,
  }: {
    id: string;
    userId: string;
    status: StoredAiAction['status'];
  }): StoredAiAction | null {
    const action = rows.get(id);
    if (!action || action.userId !== userId || action.status !== 'PENDING') {
      return null;
    }
    const moved = {
      ...action,
      status,
      executedAt: new Date(),
    } as unknown as StoredAiAction;
    rows.set(id, moved);
    return moved;
  }

  return { repository: repository as unknown as AiActionsRepository, rows };
}

function createHarness({
  confirmBeforeActions = true,
}: { confirmBeforeActions?: boolean } = {}) {
  const users = createFakeUsers();
  const notifications = createFakeNotifications();
  const facade = createFakeFacade();
  const { repository, rows } = createFakeActionsRepository();
  const registry = new AiCapabilityRegistry(repository);
  const providers = [
    new UsersAiCapabilities(users as never),
    new NotificationsAiCapabilities(notifications as never),
    new FinanceSettingsAiCapabilities(facade as never, users as never),
  ];
  for (const provider of providers) {
    registry.register(provider);
  }
  const account = {
    findById: jest.fn().mockResolvedValue({
      preferences: { ai: { confirmBeforeActions } },
      locale: 'es-DO',
      timezone: 'UTC',
    }),
  };

  return {
    registry,
    facade,
    users,
    notifications,
    rows,
    policy: new AiActionPolicyService(),
    actions: new AiActionsService(
      repository,
      new AiActionPolicyService(),
      registry,
      { get: () => 3 } as never,
      { forActions: jest.fn().mockResolvedValue(new Map()) } as never,
      account as never,
    ),
    descriptor: (capabilityId: string): AiCapabilityDescriptor => {
      const descriptor = registry
        .discover()
        .find((candidate) => candidate.id === capabilityId);
      if (!descriptor) {
        throw new Error(`El agente no publica ${capabilityId}`);
      }
      return descriptor;
    },
    definition: (capabilityId: string): AiCapabilityDefinition => {
      const definition = providers
        .flatMap((provider) => provider.describe())
        .find((candidate) => candidate.id === capabilityId);
      if (!definition) {
        throw new Error(`Nadie declara ${capabilityId}`);
      }
      return definition;
    },
  };
}

type Harness = ReturnType<typeof createHarness>;

function invalidArgumentsCode({
  harness,
  capabilityId,
  invalid,
}: {
  harness: Harness;
  capabilityId: string;
  invalid: JsonObject;
}): string {
  try {
    harness.registry.validateInput(capabilityId, invalid);
    return 'ACCEPTED';
  } catch (error) {
    return (error as { code?: string }).code ?? 'UNKNOWN';
  }
}

function storePendingAction(
  harness: Harness,
  pending: { capabilityId: string; moduleSlug: string; payload: JsonObject },
): StoredAiAction {
  const action = {
    id: `stored-${pending.capabilityId}`,
    originType: 'AGENT_CONVERSATION',
    originReference: 'conversation-1',
    conversationId: 'conversation-1',
    userId: USER_ID,
    actionType: pending.capabilityId,
    targetModule: pending.moduleSlug,
    actionVersion: 1,
    groupId: null,
    payload: pending.payload,
    policy: 'CONFIRM_REQUIRED',
    policyVersion: AI_ACTION_POLICY_VERSION,
    argumentDigest: aiActionArgumentDigest(pending.payload),
    status: 'PENDING',
    result: null,
    createdAt: new Date(),
    executedAt: null,
    confirmedAt: null,
    cancelledAt: null,
    undoneAt: null,
    undoPayload: null,
  } as unknown as StoredAiAction;
  harness.rows.set(action.id, action);
  return action;
}

function propose({
  harness,
  capabilityId,
  rawArguments,
  originType = 'AGENT_CONVERSATION',
}: {
  harness: Harness;
  capabilityId: string;
  rawArguments: JsonObject;
  originType?: 'AGENT_CONVERSATION' | 'AGENT_EMAIL';
}) {
  return harness.actions.propose({
    ctx: CONTEXT,
    capability: harness.descriptor(capabilityId),
    rawArguments,
    origin:
      originType === 'AGENT_EMAIL'
        ? { type: 'AGENT_EMAIL', reference: 'email-1' }
        : {
            type: 'AGENT_CONVERSATION',
            reference: 'conversation-1:invocation-1:call-1',
            conversationId: 'conversation-1',
          },
  });
}

describe('paridad de la configuración entre el agente y la API', () => {
  it('publica cada capacidad nueva con la ruta REST que ya existe', () => {
    const spec = JSON.parse(
      readFileSync(join(process.cwd(), 'swagger-spec.json'), 'utf8'),
    ) as { paths: Record<string, Record<string, unknown>> };

    for (const parity of PARITY) {
      expect({
        path: parity.path,
        hasMethod: Boolean(spec.paths[parity.path]?.[parity.method]),
      }).toEqual({ path: parity.path, hasMethod: true });
    }
  });

  it('declara título, reversibilidad y nivel de confirmación en cada capacidad', () => {
    const harness = createHarness();

    for (const parity of PARITY) {
      const descriptor = harness.descriptor(parity.capabilityId);
      expect(descriptor.title).toBeTruthy();
      if (descriptor.effect === 'READ') {
        expect(descriptor.reversibility).toBeUndefined();
        continue;
      }
      expect(descriptor).toMatchObject({
        reversibility: 'REVERSIBLE',
        confirmation: ALWAYS_CONFIRM.includes(parity.capabilityId)
          ? 'ALWAYS'
          : 'USER_PREFERENCE',
        undoable: true,
      });
    }
  });

  it('resuelve la confirmación con la preferencia y con el origen correo', () => {
    const harness = createHarness();

    for (const capabilityId of REVERSIBLE_WITH_USER_PREFERENCE) {
      const capability = harness.descriptor(capabilityId);
      expect({
        capabilityId,
        asked: harness.policy.decide({
          capability,
          confirmBeforeActions: true,
        }),
      }).toEqual({ capabilityId, asked: 'CONFIRM_REQUIRED' });
      expect({
        capabilityId,
        alone: harness.policy.decide({
          capability,
          confirmBeforeActions: false,
        }),
      }).toEqual({ capabilityId, alone: 'AUTO_ALLOWED' });
      expect({
        capabilityId,
        fromEmail: harness.policy.decide({
          capability,
          confirmBeforeActions: false,
          emailDerived: true,
        }),
      }).toEqual({ capabilityId, fromEmail: 'CONFIRM_REQUIRED' });
    }

    for (const capabilityId of ALWAYS_CONFIRM) {
      const capability = harness.descriptor(capabilityId);
      expect({
        capabilityId,
        alone: harness.policy.decide({
          capability,
          confirmBeforeActions: false,
        }),
      }).toEqual({ capabilityId, alone: 'CONFIRM_REQUIRED' });
      expect({
        capabilityId,
        fromEmail: harness.policy.decide({
          capability,
          confirmBeforeActions: false,
          emailDerived: true,
        }),
      }).toEqual({ capabilityId, fromEmail: 'CONFIRM_REQUIRED' });
    }
  });

  it('rechaza la misma entrada inválida por el agente y por la confirmación REST', async () => {
    const harness = createHarness();

    for (const parity of PARITY) {
      const capability = harness.descriptor(parity.capabilityId);
      expect(() =>
        harness.registry.validateInput(parity.capabilityId, parity.valid),
      ).not.toThrow();
      expect(
        invalidArgumentsCode({
          harness,
          capabilityId: parity.capabilityId,
          invalid: parity.invalid,
        }),
      ).toBe('CAPABILITY_INVALID_ARGUMENTS');

      if (capability.effect === 'READ') {
        continue;
      }

      const proposal = await propose({
        harness,
        capabilityId: parity.capabilityId,
        rawArguments: parity.invalid,
      });
      expect({
        capabilityId: parity.capabilityId,
        outcome: proposal.outcome,
        error: proposal.action.result,
      }).toEqual({
        capabilityId: parity.capabilityId,
        outcome: 'FAILED',
        error: { ok: false, error: 'CAPABILITY_INVALID_ARGUMENTS' },
      });

      const pending = storePendingAction(harness, {
        capabilityId: parity.capabilityId,
        moduleSlug: capability.moduleSlug,
        payload: parity.invalid,
      });
      const confirmed = await harness.actions.confirm(USER_ID, pending.id);
      expect({
        capabilityId: parity.capabilityId,
        confirmed: confirmed.action.result,
      }).toEqual({
        capabilityId: parity.capabilityId,
        confirmed: proposal.action.result,
      });
    }
  });

  it('cambia el idioma con confirmación y lo devuelve al deshacer', async () => {
    const harness = createHarness();
    const proposal = await propose({
      harness,
      capabilityId: 'user_profile_update',
      rawArguments: { locale: 'en-US' },
    });
    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(harness.users.updateProfile).not.toHaveBeenCalled();

    const confirmed = await harness.actions.confirm(
      USER_ID,
      proposal.action.id,
    );
    expect(confirmed.outcome).toBe('EXECUTED');
    expect(harness.users.updateProfile).toHaveBeenCalledWith(USER_ID, {
      locale: 'en-US',
    });

    const undone = await harness.actions.undo(USER_ID, proposal.action.id);
    expect(undone.outcome).toBe('UNDONE');
    expect(harness.users.updateProfile).toHaveBeenLastCalledWith(USER_ID, {
      locale: 'es-DO',
    });
  });

  it('apaga un módulo y lo enciende al deshacer', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const proposal = await propose({
      harness,
      capabilityId: 'user_module_toggle',
      rawArguments: { slug: 'finance', isEnabled: false },
    });
    expect(proposal.outcome).toBe('EXECUTED');
    expect(harness.users.updateModuleConfig).toHaveBeenCalledWith(
      USER_ID,
      'finance',
      { isEnabled: false },
    );

    const undone = await harness.actions.undo(USER_ID, proposal.action.id);
    expect(undone.outcome).toBe('UNDONE');
    expect(harness.users.updateModuleConfig).toHaveBeenLastCalledWith(
      USER_ID,
      'finance',
      { isEnabled: true },
    );
  });

  it('cambia la moneda base solo con confirmación aunque el usuario la apague', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const proposal = await propose({
      harness,
      capabilityId: 'finance_base_currency_update',
      rawArguments: { baseCurrency: 'USD' },
    });
    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(harness.facade.changeBaseCurrency).not.toHaveBeenCalled();

    const confirmed = await harness.actions.confirm(
      USER_ID,
      proposal.action.id,
    );
    expect(confirmed.outcome).toBe('EXECUTED');
    expect(harness.facade.changeBaseCurrency).toHaveBeenCalledWith(
      USER_ID,
      'USD',
    );

    const undone = await harness.actions.undo(USER_ID, proposal.action.id);
    expect(undone.outcome).toBe('UNDONE');
    expect(harness.facade.changeBaseCurrency).toHaveBeenLastCalledWith(
      USER_ID,
      'DOP',
    );
  });

  it('marca las notificaciones como leídas y las devuelve al deshacer', async () => {
    const harness = createHarness({ confirmBeforeActions: false });
    const proposal = await propose({
      harness,
      capabilityId: 'notification_mark_read',
      rawArguments: {},
    });
    expect(proposal.outcome).toBe('EXECUTED');
    expect(harness.notifications.markNotificationsRead).toHaveBeenCalledWith(
      USER_ID,
      [NOTIFICATION_ID],
    );

    const undone = await harness.actions.undo(USER_ID, proposal.action.id);
    expect(undone.outcome).toBe('UNDONE');
    expect(harness.notifications.markNotificationsUnread).toHaveBeenCalledWith(
      USER_ID,
      [NOTIFICATION_ID],
    );
  });

  it('consulta el perfil con solo los campos permitidos', async () => {
    const harness = createHarness();

    await expect(
      harness.registry.execute(CONTEXT, 'user_profile_get', {}),
    ).resolves.toEqual({
      fullName: 'Jarvin Collado',
      timezone: 'America/Santo_Domingo',
      locale: 'es-DO',
      weekStartsOn: 1,
      activeModules: ['finance'],
      lastSeenReleaseVersion: '0.136.0',
    });
  });

  it('lista y cuenta solo las notificaciones del usuario autenticado', async () => {
    const harness = createHarness();

    const list = (await harness.registry.execute(CONTEXT, 'notification_list', {
      limit: 10,
    })) as { items: Record<string, unknown>[] };
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({
      notificationId: NOTIFICATION_ID,
      title: 'Recordar cita',
    });
    expect(list.items[0]).not.toHaveProperty('userId');
    expect(harness.notifications.list).toHaveBeenCalledWith(USER_ID, {
      limit: 10,
    });

    await expect(
      harness.registry.execute(CONTEXT, 'notification_unread_count', {}),
    ).resolves.toEqual({ count: 1 });
    expect(harness.notifications.unreadCount).toHaveBeenCalledWith(USER_ID);
  });

  it('marca Novedades vistas con su vista previa y se deshace', async () => {
    const harness = createHarness();
    const proposal = await propose({
      harness,
      capabilityId: 'user_release_notes_seen_mark',
      rawArguments: { version: '0.137.0' },
    });

    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(proposal.action.preview).toMatchObject({
      summary: 'Marcar la versión 0.137.0 de Novedades como vista',
      total: 1,
      examples: [{ label: 'Versión de Novedades', detail: '0.137.0' }],
      warnings: [],
    });
    expect(harness.users.markReleaseNotesSeen).not.toHaveBeenCalled();

    const confirmed = await harness.actions.confirm(
      USER_ID,
      proposal.action.id,
    );
    expect(confirmed.outcome).toBe('EXECUTED');
    expect(harness.users.markReleaseNotesSeen).toHaveBeenCalledWith(
      USER_ID,
      '0.137.0',
    );

    const undone = await harness.actions.undo(USER_ID, proposal.action.id);
    expect(undone.outcome).toBe('UNDONE');
    expect(harness.users.markReleaseNotesSeen).toHaveBeenLastCalledWith(
      USER_ID,
      '0.136.0',
    );
  });

  it('crea un aviso con vista previa, confirma según la preferencia y se deshace', async () => {
    const harness = createHarness();
    const args = {
      type: 'reminder',
      channel: 'IN_APP',
      title: 'Recordar cita',
      body: 'Mañana a las 10',
    };
    const proposal = await propose({
      harness,
      capabilityId: 'notification_create',
      rawArguments: args,
    });

    expect(proposal.outcome).toBe('PENDING_CONFIRMATION');
    expect(proposal.action.preview).toMatchObject({
      summary: 'Crear un aviso en tus notificaciones',
      total: 1,
      examples: [
        { label: 'Título', detail: 'Recordar cita' },
        { label: 'Texto', detail: 'Mañana a las 10' },
      ],
      warnings: [],
    });
    expect(harness.notifications.create).not.toHaveBeenCalled();

    const confirmed = await harness.actions.confirm(
      USER_ID,
      proposal.action.id,
    );
    expect(confirmed.outcome).toBe('EXECUTED');
    expect(harness.notifications.create).toHaveBeenCalledWith(USER_ID, args);

    const undone = await harness.actions.undo(USER_ID, proposal.action.id);
    expect(undone.outcome).toBe('UNDONE');
    expect(harness.notifications.deleteNotification).toHaveBeenCalledWith(
      USER_ID,
      'created-1',
    );
  });

  it('con la preferencia apagada aplica las escrituras reversibles y el correo siempre confirma', async () => {
    const harness = createHarness({ confirmBeforeActions: false });

    const releaseNotes = await propose({
      harness,
      capabilityId: 'user_release_notes_seen_mark',
      rawArguments: { version: '0.137.0' },
    });
    expect(releaseNotes.outcome).toBe('EXECUTED');

    const created = await propose({
      harness,
      capabilityId: 'notification_create',
      rawArguments: {
        type: 'reminder',
        channel: 'IN_APP',
        title: 'Recordar cita',
        body: 'Mañana a las 10',
      },
    });
    expect(created.outcome).toBe('EXECUTED');

    const emailCreated = await propose({
      harness,
      capabilityId: 'notification_create',
      rawArguments: {
        type: 'reminder',
        channel: 'IN_APP',
        title: 'Desde el correo',
        body: 'Debe confirmarse',
      },
      originType: 'AGENT_EMAIL',
    });
    expect(emailCreated.outcome).toBe('PENDING_CONFIRMATION');
  });

  it('una notificación ajena responde no encontrada', async () => {
    const harness = createHarness({ confirmBeforeActions: false });

    const proposal = await propose({
      harness,
      capabilityId: 'notification_mark_read',
      rawArguments: { notificationId: OTHER_USER_NOTIFICATION_ID },
    });

    expect(proposal.outcome).toBe('FAILED');
    expect(proposal.action.result).toEqual({
      ok: false,
      error: 'NOTIFICATION_NOT_FOUND',
    });
    expect(harness.notifications.markNotificationsRead).not.toHaveBeenCalled();
  });

  it('no deja cambiar la moneda base por los ajustes del módulo', async () => {
    const harness = createHarness({ confirmBeforeActions: false });

    const proposal = await propose({
      harness,
      capabilityId: 'user_module_settings_update',
      rawArguments: {
        slug: 'finance',
        config: { baseCurrency: 'USD' },
      },
    });

    expect(proposal.outcome).toBe('FAILED');
    expect(proposal.action.result).toEqual({
      ok: false,
      error: 'MODULE_SETTINGS_REQUIRES_DEDICATED_ACTION',
    });
    expect(harness.users.updateModuleConfig).not.toHaveBeenCalled();
  });
});
