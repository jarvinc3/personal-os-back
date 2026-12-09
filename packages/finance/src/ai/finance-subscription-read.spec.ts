import { NotFoundException } from '@nestjs/common';
import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  PATTERN_ID,
  SUBSCRIPTION_ID,
  UNKNOWN_ID,
  asFacade,
  createFakeFacade,
} from './finance-ai-spec-helpers';

const CONTEXT: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

function createProvider() {
  const facade = createFakeFacade();
  const provider = new FinanceAiCapabilities(
    { getAnalyticsSummary: jest.fn() } as never,
    {
      userModule: { findFirst: jest.fn().mockResolvedValue({ id: 'um-1' }) },
      user: {
        findUnique: jest.fn().mockResolvedValue({ timezone: 'UTC' }),
      },
    } as never,
    { lookup: jest.fn() } as never,
    asFacade(facade),
  );
  return { provider, facade };
}

describe('lecturas de suscripciones y recurrentes para el agente', () => {
  it('lista las suscripciones con tope de página y sin campos del contrato HTTP', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_subscription_list',
      { limit: 5 },
    )) as Record<string, unknown>;

    expect(facade.listSubscriptionPage).toHaveBeenCalledWith('user-1', {
      limit: 5,
    });
    expect(output.subscriptions).toEqual([
      expect.objectContaining({
        subscriptionId: SUBSCRIPTION_ID,
        name: 'Netflix',
        amount: '900.00',
        monthlyEquivalent: '900.00',
        categoryName: 'Streaming',
        paymentMethod: 'Visa Oro',
      }),
    ]);
    expect(output.hasMore).toBe(false);
  });

  it('rechaza un tope fuera de rango antes de leer', async () => {
    const { provider, facade } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'finance_subscription_list', { limit: 200 }),
    ).rejects.toThrow();
    expect(facade.listSubscriptionPage).not.toHaveBeenCalled();
  });

  it('resume el costo mensual con su desglose en la misma respuesta', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_subscription_summary',
      { by: 'currency' },
    )) as Record<string, unknown>;

    expect(facade.getSubscriptionsBreakdown).toHaveBeenCalledWith(
      'user-1',
      'currency',
    );
    expect(output).toMatchObject({
      baseCurrency: 'DOP',
      activeCount: 3,
      monthlyCost: '1500.00',
      annualCost: '18000.00',
      trend: { direction: 'up', percent: 25 },
      breakdown: {
        by: 'category',
        items: [{ key: 'streaming', label: 'Streaming', count: 2 }],
      },
    });
  });

  it('junta los próximos cobros de suscripciones y recurrentes sin repetir el mismo', async () => {
    const { provider, facade } = createProvider();
    facade.getUpcomingRecurring.mockResolvedValue([
      {
        id: PATTERN_ID,
        merchantName: 'Spotify',
        avgAmount: '300.00',
        currency: 'DOP',
        nextExpectedDate: '2026-12-20',
        daysUntil: 10,
      },
      {
        id: 'pattern-2',
        merchantName: 'Netflix',
        avgAmount: '900.00',
        currency: 'DOP',
        nextExpectedDate: '2026-12-15',
        daysUntil: 5,
      },
    ]);

    const output = (await provider.execute(
      CONTEXT,
      'finance_subscription_upcoming',
      { days: 30 },
    )) as Record<string, unknown>;
    const items = output.items as Array<Record<string, unknown>>;

    expect(items.map((item) => item.name)).toEqual(['Netflix', 'Spotify']);
    expect(items[0]).toMatchObject({
      kind: 'SUBSCRIPTION',
      date: '2026-12-15',
    });
    expect(items[1]).toMatchObject({ kind: 'RECURRING', amount: '300.00' });
  });

  it('acota las alertas activas y dice si quedaron más', async () => {
    const { provider, facade } = createProvider();
    facade.getSubscriptionAlerts.mockResolvedValue(
      Array.from({ length: 25 }, (_, index) => ({
        id: `alert-${index}`,
        kind: 'UPCOMING_CHARGE',
        subscriptionId: SUBSCRIPTION_ID,
        subscriptionName: 'Netflix',
        date: '2026-12-15',
        currency: 'DOP',
        amount: '900.00',
        previousAmount: null,
        expectedAmount: null,
        percent: null,
        daysUntil: 5,
      })),
    );

    const output = (await provider.execute(
      CONTEXT,
      'finance_subscription_alert_list',
      {},
    )) as Record<string, unknown>;

    expect(output.alerts).toHaveLength(20);
    expect(output.hasMore).toBe(true);
  });

  it('lista los patrones recurrentes con su próxima fecha esperada', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(CONTEXT, 'finance_recurring_list', {
      status: 'CONFIRMED',
    })) as Record<string, unknown>;

    expect(facade.listRecurringPatterns).toHaveBeenCalledWith('user-1', {
      limit: 20,
      status: 'CONFIRMED',
    });
    expect(output.patterns).toEqual([
      expect.objectContaining({
        patternId: PATTERN_ID,
        merchantName: 'Spotify',
        avgAmount: '300.00',
        nextExpectedDate: '2026-12-20',
      }),
    ]);
  });

  it('una suscripción ajena responde no encontrada antes de tocarla', async () => {
    const { provider, facade } = createProvider();
    facade.getSubscription.mockRejectedValueOnce(
      new NotFoundException('Suscripción no encontrada'),
    );

    await expect(
      provider.execute(CONTEXT, 'finance_subscription_pause', {
        subscriptionId: UNKNOWN_ID,
      }),
    ).rejects.toMatchObject({ code: 'SUBSCRIPTION_NOT_FOUND' });
    expect(facade.pauseSubscription).not.toHaveBeenCalled();
  });

  it('solo devuelve los campos de la suscripción que el modelo necesita', () => {
    const { provider } = createProvider();
    const definition = provider
      .describe()
      .find((candidate) => candidate.id === 'finance_subscription_list');

    expect(definition?.effect).toBe('READ');
    expect(definition?.actionPolicy).toBeUndefined();
    expect(
      Object.keys(
        (
          definition?.outputSchema as {
            properties: { subscriptions: { items: { properties: object } } };
          }
        ).properties.subscriptions.items.properties,
      ),
    ).toEqual([
      'subscriptionId',
      'name',
      'amount',
      'currency',
      'billingCycle',
      'billingInterval',
      'nextBillingDate',
      'status',
      'trialEndsAt',
      'categoryName',
      'paymentMethod',
      'monthlyEquivalent',
      'annualEquivalent',
      'daysUntil',
      'lastChargeMismatch',
    ]);
  });
});
