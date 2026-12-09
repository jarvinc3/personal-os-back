import type { AiExecutionContext } from '@personal-os/contracts';
import type { UsersService } from '../application/users.service';
import { UsersAiCapabilities } from './users-ai-capabilities';

const CONTEXT: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

type StoredUser = {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  timezone: string;
  locale: string;
  preferences: Record<string, unknown>;
  userModules: Array<{
    slug: string;
    isEnabled: boolean;
    config: Record<string, unknown>;
    enabledAt: string;
  }>;
};

function deepMerge(
  current: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const merged = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) {
      continue;
    }
    const existing = merged[key];
    merged[key] =
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      existing !== null &&
      typeof existing === 'object' &&
      !Array.isArray(existing)
        ? deepMerge(
            existing as Record<string, unknown>,
            value as Record<string, unknown>,
          )
        : value;
  }
  return merged;
}

/** Doble de `UsersService`: guarda un usuario y aplica los cambios como el real. */
function createFakeUsers() {
  const user: StoredUser = {
    id: CONTEXT.userId,
    fullName: 'Jarvin Collado',
    avatarUrl: null,
    timezone: 'America/Santo_Domingo',
    locale: 'es-DO',
    preferences: {
      regional: { weekStartsOn: 1 },
      notifications: {
        channels: { push: true, email: false, inApp: true },
        quietHours: { enabled: false, start: '22:00', end: '08:00' },
      },
    },
    userModules: [
      {
        slug: 'finance',
        isEnabled: true,
        config: {
          baseCurrency: 'DOP',
          notifications: { budgetAlerts: true, weeklySummary: true },
        },
        enabledAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  };

  const users = {
    findById: jest.fn(() => structuredClone(user)),
    updateProfile: jest.fn(
      (
        _userId: string,
        dto: {
          fullName?: string;
          timezone?: string;
          locale?: string;
          avatarUrl?: string | null;
          preferences?: Record<string, unknown>;
        },
      ) => {
        if (dto.fullName !== undefined) {
          user.fullName = dto.fullName;
        }
        if (dto.timezone !== undefined) {
          user.timezone = dto.timezone;
        }
        if (dto.locale !== undefined) {
          user.locale = dto.locale;
        }
        if (dto.avatarUrl !== undefined) {
          user.avatarUrl = dto.avatarUrl;
        }
        if (dto.preferences !== undefined) {
          user.preferences = deepMerge(user.preferences, dto.preferences);
        }
        return structuredClone(user);
      },
    ),
    updateModuleConfig: jest.fn(
      (
        _userId: string,
        slug: string,
        dto: { isEnabled?: boolean; config?: Record<string, unknown> },
      ) => {
        const row = user.userModules.find((entry) => entry.slug === slug);
        if (!row) {
          user.userModules.push({
            slug,
            isEnabled: dto.isEnabled ?? true,
            config: dto.config ?? {},
            enabledAt: '2026-12-09T00:00:00.000Z',
          });
          return structuredClone(user);
        }
        if (dto.isEnabled !== undefined) {
          row.isEnabled = dto.isEnabled;
        }
        if (dto.config !== undefined) {
          row.config = deepMerge(row.config, dto.config);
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
  };

  return { users, user };
}

function createProvider() {
  const { users, user } = createFakeUsers();
  const provider = new UsersAiCapabilities(users as unknown as UsersService);
  return { provider, users, user };
}

function definitionOf(provider: UsersAiCapabilities, capabilityId: string) {
  const definition = provider
    .describe()
    .find((candidate) => candidate.id === capabilityId);
  if (!definition) {
    throw new Error(`La cuenta no declara ${capabilityId}`);
  }
  return definition;
}

function undoOf(provider: UsersAiCapabilities, capabilityId: string) {
  const definition = definitionOf(provider, capabilityId);
  if (!definition.undo || !definition.undoCheck) {
    throw new Error(`${capabilityId} no declara deshacer`);
  }
  return { undo: definition.undo, undoCheck: definition.undoCheck };
}

describe('capacidades de la cuenta para el agente', () => {
  it('declara las cinco acciones en el alcance de la cuenta con su deshacer', () => {
    const { provider } = createProvider();

    expect(
      provider.describe().map((definition) => ({
        id: definition.id,
        moduleSlug: definition.moduleSlug,
        reversibility: definition.reversibility,
        confirmation: definition.confirmation,
      })),
    ).toEqual([
      {
        id: 'user_profile_update',
        moduleSlug: 'account',
        reversibility: 'REVERSIBLE',
        confirmation: 'USER_PREFERENCE',
      },
      {
        id: 'user_week_start_update',
        moduleSlug: 'account',
        reversibility: 'REVERSIBLE',
        confirmation: 'USER_PREFERENCE',
      },
      {
        id: 'user_module_toggle',
        moduleSlug: 'account',
        reversibility: 'REVERSIBLE',
        confirmation: 'USER_PREFERENCE',
      },
      {
        id: 'user_module_settings_update',
        moduleSlug: 'account',
        reversibility: 'REVERSIBLE',
        confirmation: 'USER_PREFERENCE',
      },
      {
        id: 'notification_preferences_update',
        moduleSlug: 'account',
        reversibility: 'REVERSIBLE',
        confirmation: 'USER_PREFERENCE',
      },
    ]);
    for (const definition of provider.describe()) {
      expect(definition.title?.length).toBeGreaterThan(0);
      expect(undoOf(provider, definition.id).undo).toBeInstanceOf(Function);
    }
  });

  it('cambia el idioma y lo devuelve al deshacer', async () => {
    const { provider, users } = createProvider();

    const output = (await provider.execute(CONTEXT, 'user_profile_update', {
      locale: 'en-US',
    })) as Record<string, unknown>;

    expect(output).toMatchObject({
      locale: 'en-US',
      previous: { locale: 'es-DO' },
    });
    expect(users.updateProfile).toHaveBeenCalledWith('user-1', {
      locale: 'en-US',
    });

    const { undo } = undoOf(provider, 'user_profile_update');
    await undo(CONTEXT, {
      payload: { locale: 'en-US' },
      appliedResult: output,
    });

    expect(users.updateProfile).toHaveBeenLastCalledWith('user-1', {
      locale: 'es-DO',
    });
  });

  it('no deshace el perfil si alguien cambió el campo después', async () => {
    const { provider, users } = createProvider();
    const { undoCheck } = undoOf(provider, 'user_profile_update');
    users.updateProfile.mockResolvedValueOnce({
      ...users.findById('user-1'),
      locale: 'fr-FR',
    });

    await expect(
      undoCheck(CONTEXT, {
        payload: { locale: 'en-US' },
        appliedResult: { locale: 'en-US', previous: { locale: 'es-DO' } },
      }),
    ).resolves.toBe('UNDO_TARGET_CHANGED');
  });

  it('rechaza un campo del perfil que no existe', async () => {
    const { provider } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'user_profile_update', { surname: 'Collado' }),
    ).rejects.toThrow();
  });

  it('elige el inicio de semana y lo deshace', async () => {
    const { provider, users } = createProvider();

    const output = (await provider.execute(CONTEXT, 'user_week_start_update', {
      weekStartsOn: 0,
    })) as Record<string, unknown>;

    expect(output).toEqual({ weekStartsOn: 0, previousWeekStartsOn: 1 });
    expect(users.updateProfile).toHaveBeenCalledWith('user-1', {
      preferences: { regional: { weekStartsOn: 0 } },
    });

    const { undo } = undoOf(provider, 'user_week_start_update');
    await undo(CONTEXT, {
      payload: { weekStartsOn: 0 },
      appliedResult: output,
    });
    expect(users.updateProfile).toHaveBeenLastCalledWith('user-1', {
      preferences: { regional: { weekStartsOn: 1 } },
    });
  });

  it('apaga un módulo y lo vuelve a encender al deshacer', async () => {
    const { provider, users } = createProvider();

    const output = (await provider.execute(CONTEXT, 'user_module_toggle', {
      slug: 'finance',
      isEnabled: false,
    })) as Record<string, unknown>;

    expect(output).toEqual({
      slug: 'finance',
      isEnabled: false,
      previousEnabled: true,
    });

    const { undo } = undoOf(provider, 'user_module_toggle');
    await undo(CONTEXT, { payload: {}, appliedResult: output });
    expect(users.updateModuleConfig).toHaveBeenLastCalledWith(
      'user-1',
      'finance',
      { isEnabled: true },
    );
  });

  it('un módulo desconocido responde con su código', async () => {
    const { provider, users } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'user_module_toggle', {
        slug: 'ventas',
        isEnabled: true,
      }),
    ).rejects.toMatchObject({ code: 'MODULE_NOT_FOUND' });
    expect(users.updateModuleConfig).not.toHaveBeenCalled();
  });

  it('cambia los ajustes de un módulo y devuelve cada valor al deshacer', async () => {
    const { provider, users } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'user_module_settings_update',
      { slug: 'finance', config: { notifications: { budgetAlerts: false } } },
    )) as Record<string, unknown>;

    expect(
      (output.previous as Record<string, Record<string, unknown>>)
        .notifications,
    ).toEqual({ budgetAlerts: true });

    const { undo } = undoOf(provider, 'user_module_settings_update');
    await undo(CONTEXT, { payload: {}, appliedResult: output });
    expect(users.updateModuleConfig).toHaveBeenLastCalledWith(
      'user-1',
      'finance',
      { config: { notifications: { budgetAlerts: true } } },
    );
  });

  it('no deja cambiar la moneda base por los ajustes del módulo', async () => {
    const { provider, users } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'user_module_settings_update', {
        slug: 'finance',
        config: { baseCurrency: 'USD' },
      }),
    ).rejects.toMatchObject({
      code: 'MODULE_SETTINGS_REQUIRES_DEDICATED_ACTION',
    });
    expect(users.updateModuleConfig).not.toHaveBeenCalled();
  });

  it('cambia los canales y el silencio, y los deshace', async () => {
    const { provider, users } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'notification_preferences_update',
      {
        channels: { email: true },
        quietHours: { enabled: true, start: '23:00' },
      },
    )) as Record<string, unknown>;

    expect(output).toMatchObject({
      channels: { push: true, email: true, inApp: true },
      quietHours: { enabled: true, start: '23:00', end: '08:00' },
      previous: {
        channels: { push: true, email: false, inApp: true },
        quietHours: { enabled: false, start: '22:00' },
      },
    });

    const { undo } = undoOf(provider, 'notification_preferences_update');
    await undo(CONTEXT, { payload: {}, appliedResult: output });
    const restored = users.findById('user-1') as unknown as {
      preferences: { notifications: { channels: { email: boolean } } };
    };
    expect(restored.preferences.notifications.channels.email).toBe(false);
  });

  it('rechaza una preferencia de notificaciones vacía o con una hora inválida', async () => {
    const { provider } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'notification_preferences_update', {}),
    ).rejects.toThrow();
    await expect(
      provider.execute(CONTEXT, 'notification_preferences_update', {
        quietHours: { start: '25:00' },
      }),
    ).rejects.toThrow();
  });

  it('el perfil es la única fuente: no toca datos de otro usuario', async () => {
    const { provider, users } = createProvider();

    await provider.execute(CONTEXT, 'user_profile_update', {
      fullName: 'Otro Nombre',
    });

    expect(users.updateProfile).toHaveBeenCalledTimes(1);
    expect(users.updateProfile.mock.calls[0]?.[0]).toBe('user-1');
  });
});
