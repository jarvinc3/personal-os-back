import type { AiExecutionContext } from '@personal-os/contracts';
import type { UsersService } from '@personal-os/users';
import { FinanceSettingsAiCapabilities } from './finance-settings-ai-capabilities';
import { asFacade, createFakeFacade } from './finance-ai-spec-helpers';

const CONTEXT: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

type FinanceModuleRow = {
  slug: string;
  isEnabled: boolean;
  config: Record<string, unknown>;
  enabledAt: string;
};

/** Doble de `UsersService` que aplica el patch de config como el real. */
function createFakeUsers() {
  const userModules: FinanceModuleRow[] = [
    {
      slug: 'finance',
      isEnabled: true,
      config: { notifications: { budgetAlerts: true, weeklySummary: false } },
      enabledAt: '2026-01-01T00:00:00.000Z',
    },
  ];
  const users = {
    findById: jest.fn(() => ({
      id: CONTEXT.userId,
      userModules: structuredClone(userModules),
    })),
    updateModuleConfig: jest.fn(
      (
        _userId: string,
        slug: string,
        dto: { isEnabled?: boolean; config?: Record<string, unknown> },
      ) => {
        const row = userModules.find((entry) => entry.slug === slug);
        if (row && dto.config !== undefined) {
          row.config = {
            ...row.config,
            ...dto.config,
            notifications: {
              ...(row.config.notifications as Record<string, unknown>),
              ...notificationsPatch(dto.config.notifications),
            },
          };
        }
        return {
          id: CONTEXT.userId,
          userModules: structuredClone(userModules),
        };
      },
    ),
  };
  return { users, userModules };
}

function notificationsPatch(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function createProvider() {
  const facade = createFakeFacade();
  const { users, userModules } = createFakeUsers();
  const provider = new FinanceSettingsAiCapabilities(
    asFacade(facade),
    users as unknown as UsersService,
  );
  return { provider, facade, users, userModules };
}

function definitionOf(
  provider: FinanceSettingsAiCapabilities,
  capabilityId: string,
) {
  const definition = provider
    .describe()
    .find((candidate) => candidate.id === capabilityId);
  if (!definition) {
    throw new Error(`Ajustes de Finanzas no declara ${capabilityId}`);
  }
  return definition;
}

describe('ajustes de Finanzas desde el agente', () => {
  it('cambiar la moneda base siempre confirma y se deshace volviendo atrás', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_base_currency_update');

    expect(definition).toMatchObject({
      moduleSlug: 'finance',
      effect: 'WRITE',
      reversibility: 'REVERSIBLE',
      confirmation: 'ALWAYS',
    });

    const output = (await provider.execute(
      CONTEXT,
      'finance_base_currency_update',
      { baseCurrency: 'usd' },
    )) as Record<string, unknown>;

    expect(facade.changeBaseCurrency).toHaveBeenCalledWith('user-1', 'USD');
    expect(output).toEqual({
      baseCurrency: 'USD',
      previousBaseCurrency: 'DOP',
      rebasedTransactions: 3,
      rebasedBudgets: 1,
    });

    facade.getBaseCurrency.mockResolvedValueOnce('USD');
    await expect(
      definition.undoCheck?.(CONTEXT, {
        payload: { baseCurrency: 'USD' },
        appliedResult: output,
      }),
    ).resolves.toBeNull();

    await definition.undo?.(CONTEXT, {
      payload: { baseCurrency: 'USD' },
      appliedResult: output,
    });
    expect(facade.changeBaseCurrency).toHaveBeenLastCalledWith('user-1', 'DOP');
  });

  it('no deshace la moneda base si ya se cambió otra vez', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_base_currency_update');
    facade.getBaseCurrency.mockResolvedValueOnce('EUR');

    await expect(
      definition.undoCheck?.(CONTEXT, {
        payload: {},
        appliedResult: {
          baseCurrency: 'USD',
          previousBaseCurrency: 'DOP',
        },
      }),
    ).resolves.toBe('UNDO_TARGET_CHANGED');
  });

  it('rechaza una moneda que no tiene forma ISO antes de tocar el dominio', async () => {
    const { provider, facade } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'finance_base_currency_update', {
        baseCurrency: 'dolares',
      }),
    ).rejects.toThrow();
    expect(facade.changeBaseCurrency).not.toHaveBeenCalled();
  });

  it('lee los tipos de cambio contra la moneda base del usuario', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_exchange_rate_list',
      { quotes: ['usd', 'eur'] },
    )) as Record<string, unknown>;

    expect(facade.getExchangeRates).toHaveBeenCalledWith(
      'DOP',
      ['USD', 'EUR'],
      expect.any(Date),
    );
    expect(output).toEqual({
      baseCurrency: 'DOP',
      date: '2026-12-09',
      rates: [
        { currency: 'USD', rate: '58.50' },
        { currency: 'EUR', rate: null },
      ],
    });
  });

  it('no acepta más de veinte monedas por lectura', async () => {
    const { provider, facade } = createProvider();
    const quotes = Array.from(
      { length: 21 },
      (_, index) => `Q${String(index).padStart(2, '0')}`,
    );

    await expect(
      provider.execute(CONTEXT, 'finance_exchange_rate_list', { quotes }),
    ).rejects.toThrow();
    expect(facade.getExchangeRates).not.toHaveBeenCalled();
  });

  it('cambia un aviso de Finanzas y lo devuelve al deshacer', async () => {
    const { provider, users, userModules } = createProvider();
    const definition = definitionOf(
      provider,
      'finance_notification_preferences_update',
    );

    const output = (await provider.execute(
      CONTEXT,
      'finance_notification_preferences_update',
      { budgetAlerts: false, weeklySummary: true },
    )) as Record<string, unknown>;

    expect(output).toMatchObject({
      budgetAlerts: false,
      weeklySummary: true,
      previous: { budgetAlerts: true, weeklySummary: false },
    });
    expect(users.updateModuleConfig).toHaveBeenCalledWith('user-1', 'finance', {
      config: { notifications: { budgetAlerts: false, weeklySummary: true } },
    });

    await definition.undo?.(CONTEXT, { payload: {}, appliedResult: output });

    const config = userModules[0]?.config as {
      notifications: Record<string, boolean>;
    };
    expect(config.notifications).toMatchObject({
      budgetAlerts: true,
      weeklySummary: false,
    });
  });

  it('no deshace los avisos si alguien los cambió después', async () => {
    const { provider, users } = createProvider();
    const definition = definitionOf(
      provider,
      'finance_notification_preferences_update',
    );
    users.findById.mockResolvedValueOnce({
      id: CONTEXT.userId,
      userModules: [
        {
          slug: 'finance',
          isEnabled: true,
          config: { notifications: { budgetAlerts: false } },
          enabledAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    });

    await expect(
      definition.undoCheck?.(CONTEXT, {
        payload: {},
        appliedResult: {
          budgetAlerts: false,
          previous: { budgetAlerts: true },
        },
      }),
    ).resolves.toBeNull();
  });

  it('un aviso con un valor que no es booleano se rechaza', async () => {
    const { provider } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'finance_notification_preferences_update', {
        budgetAlerts: 'no',
      }),
    ).rejects.toThrow();
  });
});
