import { FinanceAiCapabilities } from './finance-ai-capabilities';

describe('FinanceAiCapabilities', () => {
  const ctx = {
    userId: 'user-1',
    invocationId: 'invocation-1',
    correlationId: 'conversation-1',
  };

  function setup(timezone = 'America/New_York', enabled = true) {
    const entities = {
      lookup: jest.fn().mockResolvedValue([{ id: 'goal-1' }]),
    };
    const analytics = {
      getAnalyticsSummary: jest.fn().mockResolvedValue({
        baseCurrency: 'USD',
        cashFlow: '100.00',
        totals: { income: '500.00', expenses: '400.00' },
      }),
    };
    const prisma = {
      userModule: {
        findFirst: jest.fn().mockResolvedValue(enabled ? { id: 'um-1' } : null),
      },
      user: { findUnique: jest.fn().mockResolvedValue({ timezone }) },
    };
    const facade = {
      getBaseCurrency: jest.fn().mockResolvedValue('DOP'),
      listAccounts: jest.fn().mockResolvedValue([]),
      listCards: jest.fn().mockResolvedValue([]),
      listCategories: jest.fn().mockResolvedValue([]),
      listInstitutions: jest
        .fn()
        .mockResolvedValue({ items: [], nextCursor: null, hasMore: false }),
      listBudgets: jest.fn().mockResolvedValue([]),
      getBudget: jest.fn(),
      updateBudget: jest.fn(),
    };
    return {
      service: new FinanceAiCapabilities(
        analytics as never,
        prisma as never,
        entities as never,
        facade as never,
      ),
      analytics,
      prisma,
      entities,
      facade,
    };
  }

  it('exposes a read-only validated monthly spending capability', async () => {
    const { service, analytics, prisma } = setup();
    const [definition] = service.describe();
    expect(definition).toMatchObject({
      id: 'finance_monthly_summary',
      moduleSlug: 'finance',
      effect: 'READ',
    });
    await expect(service.isAvailable(ctx)).resolves.toBe(true);
    await expect(
      service.execute(ctx, definition.id, { month: '2026-03' }),
    ).resolves.toEqual({
      month: '2026-03',
      baseCurrency: 'USD',
      income: '500.00',
      expenses: '400.00',
      cashFlow: '100.00',
    });
    const [userId, from, to] = analytics.getAnalyticsSummary.mock.calls[0];
    expect(userId).toBe('user-1');
    expect(from).toBe('2026-03-01T05:00:00.000Z');
    expect(to).toBe('2026-04-01T03:59:59.999Z');
    expect(prisma.userModule.findFirst).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        isEnabled: true,
        module: { slug: 'finance' },
      },
      select: { id: true },
    });
  });

  it('declara la comprobación agrupada del cambio de tope', () => {
    const { service } = setup();
    const definition = service
      .describe()
      .find((candidate) => candidate.id === 'finance_budget_update_limit');

    expect(definition?.undoCheck).toBeInstanceOf(Function);
    expect(definition?.undoCheckBatch).toBeInstanceOf(Function);
  });

  it('resuelve savings_goal del contrato de chat con el tipo de lookup Finance', async () => {
    const { service, entities } = setup();
    await expect(
      service.resolveEntity(ctx, { type: 'savings_goal', id: 'goal-1' }),
    ).resolves.toEqual({
      type: 'savings_goal',
      id: 'goal-1',
      name: 'savings_goal',
      summary: '',
    });
    expect(entities.lookup).toHaveBeenCalledWith('user-1', [
      { type: 'savingsGoal', id: 'goal-1' },
    ]);
  });

  it('entrega al agente el nombre y los datos cortos de la entidad, no el DTO completo', async () => {
    const { service, entities } = setup();
    entities.lookup.mockResolvedValue([
      {
        id: 'budget-1',
        categoryId: 'category-1',
        category: { id: 'category-1', name: 'Alimentación' },
        amountSpent: '7605.00',
        amountLimit: '6500.00',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        userId: 'user-1',
      },
    ]);

    const resolved = await service.resolveEntity(ctx, {
      type: 'budget',
      id: 'budget-1',
    });

    expect(resolved).toEqual({
      type: 'budget',
      id: 'budget-1',
      name: 'Alimentación',
      summary:
        'amountSpent: 7605.00; amountLimit: 6500.00; periodStart: 2026-12-01; periodEnd: 2026-12-31',
    });
  });

  it('rechaza los tipos fuera del contrato resoluble en vez de tratarlos como entidad ausente', async () => {
    const { service, entities } = setup();
    await expect(
      service.resolveEntity(ctx, { type: 'email_message', id: 'mail-1' }),
    ).rejects.toThrow('Tipo de entidad no soportado');
    expect(entities.lookup).not.toHaveBeenCalled();
  });

  it('arma las opciones de una pregunta con las cuentas del usuario y sin datos de la cuenta', async () => {
    const { service, facade } = setup();
    facade.listAccounts.mockResolvedValue([
      {
        id: 'account-1',
        name: 'Efectivo',
        number: '1234567890123456',
        balance: '1250.00',
      },
      { id: 'account-2', name: '  ', number: null, balance: '0.00' },
    ]);

    await expect(service.listEntityOptions(ctx, 'account')).resolves.toEqual([
      { value: 'account-1', label: 'Efectivo' },
    ]);
  });

  it('ofrece las categorías, las tarjetas y la primera página de instituciones', async () => {
    const { service, facade } = setup();
    facade.listCategories.mockResolvedValue([
      { id: 'category-1', name: 'Alimentación' },
    ]);
    facade.listCards.mockResolvedValue([{ id: 'card-1', name: 'Visa' }]);
    facade.listInstitutions.mockResolvedValue({
      items: [{ id: 'institution-1', name: 'BHD' }],
      nextCursor: null,
      hasMore: false,
    });

    await expect(service.listEntityOptions(ctx, 'category')).resolves.toEqual([
      { value: 'category-1', label: 'Alimentación' },
    ]);
    await expect(service.listEntityOptions(ctx, 'card')).resolves.toEqual([
      { value: 'card-1', label: 'Visa' },
    ]);
    await expect(
      service.listEntityOptions(ctx, 'institution'),
    ).resolves.toEqual([{ value: 'institution-1', label: 'BHD' }]);
    expect(facade.listInstitutions).toHaveBeenCalledWith('user-1', 20);
  });

  it('no opina sobre un tipo de entidad que no ofrece', async () => {
    const { service } = setup();

    await expect(
      service.listEntityOptions(ctx, 'transaction' as never),
    ).resolves.toBeNull();
  });

  it('rejects an invalid month and reports disabled Finance as unavailable', async () => {
    const { service, analytics } = setup('America/Santo_Domingo', false);
    const [definition] = service.describe();

    await expect(
      service.execute(ctx, definition.id, { month: 'not-a-month' }),
    ).rejects.toThrow();
    expect(analytics.getAnalyticsSummary).not.toHaveBeenCalled();
    await expect(service.isAvailable(ctx)).resolves.toBe(false);
    await expect(service.readContext(ctx)).resolves.toEqual({
      available: false,
    });
  });
});
