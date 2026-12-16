import { NotFoundException } from '@nestjs/common';
import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  ACCOUNT_ID,
  CARD_ID,
  CATEGORY_ID,
  LOAN_ID,
  MERCHANT_ID,
  OTHER_MERCHANT_ID,
  PAYMENT_ID,
  SAVINGS_GOAL_ID,
  SUBSCRIPTION_ID,
  TRANSACTION_ID,
  UNKNOWN_ID,
  asFacade,
  createFakeFacade,
  fakeAllocation,
  fakeSubscription,
} from './finance-ai-spec-helpers';

const CONTEXT: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

const BUDGET_ID = '33333333-3333-4333-8333-333333333333';

function createProvider() {
  const facade = createFakeFacade();
  const entities = {
    lookup: jest.fn().mockResolvedValue([{ id: ACCOUNT_ID, name: 'Ahorro' }]),
  };
  const provider = new FinanceAiCapabilities(
    { getAnalyticsSummary: jest.fn() } as never,
    {
      userModule: { findFirst: jest.fn().mockResolvedValue({ id: 'um-1' }) },
      user: {
        findUnique: jest.fn().mockResolvedValue({ timezone: 'UTC' }),
      },
    } as never,
    entities as never,
    asFacade(facade),
  );
  return { provider, facade, entities };
}

function definitionOf(provider: FinanceAiCapabilities, capabilityId: string) {
  const definition = provider
    .describe()
    .find((candidate) => candidate.id === capabilityId);
  if (!definition) {
    throw new Error(`Finance no declara ${capabilityId}`);
  }
  return definition;
}

const READ_CAPABILITIES = [
  'finance_account_get',
  'finance_account_history',
  'finance_card_get',
  'finance_card_history',
  'finance_budget_get',
  'finance_budget_transactions',
  'finance_currency_list',
  'finance_entity_lookup',
  'finance_quick_entry_parse',
  'finance_merchant_suggest',
  'finance_merchant_get',
  'finance_merchant_duplicates',
  'finance_loan_get',
  'finance_loan_installments',
  'finance_savings_goal_get',
  'finance_savings_goal_allocations',
  'finance_subscription_get',
  'finance_subscription_payments',
] as const;

describe('lecturas de detalle de Finanzas para el agente', () => {
  it('declara las dieciocho herramientas como lecturas sin política de acción', () => {
    const { provider } = createProvider();

    for (const capabilityId of READ_CAPABILITIES) {
      const definition = definitionOf(provider, capabilityId);
      expect({
        capabilityId,
        effect: definition.effect,
        actionPolicy: definition.actionPolicy,
        reversibility: definition.reversibility,
        confirmation: definition.confirmation,
      }).toEqual({
        capabilityId,
        effect: 'READ',
        actionPolicy: undefined,
        reversibility: undefined,
        confirmation: undefined,
      });
    }
  });

  it('devuelve el detalle de una cuenta y de su historial paginado', async () => {
    const { provider, facade } = createProvider();

    const account = (await provider.execute(CONTEXT, 'finance_account_get', {
      accountId: ACCOUNT_ID,
    })) as Record<string, unknown>;
    expect(facade.getAccount).toHaveBeenCalledWith('user-1', ACCOUNT_ID);
    expect(account).toMatchObject({
      accountId: ACCOUNT_ID,
      name: 'Ahorro',
      balance: '1000.00',
      earmarkedAmount: '100.00',
      freeBalance: '900.00',
      institutionName: 'Banco Uno',
      accountNumberLast4: '1234',
      isDefaultForInstitution: true,
    });

    const history = (await provider.execute(
      CONTEXT,
      'finance_account_history',
      { accountId: ACCOUNT_ID, limit: 1 },
    )) as { items: Record<string, unknown>[] };
    expect(facade.getAccountHistory).toHaveBeenCalledWith(
      'user-1',
      ACCOUNT_ID,
      { limit: 1 },
    );
    expect(history.items[0]).toMatchObject({
      historyId: 'event-1',
      kind: 'ADJUSTMENT',
      amount: '100.00',
      payload: { transactionId: TRANSACTION_ID },
    });
  });

  it('devuelve el detalle de una tarjeta y de su historial paginado', async () => {
    const { provider, facade } = createProvider();

    const card = (await provider.execute(CONTEXT, 'finance_card_get', {
      cardId: CARD_ID,
    })) as Record<string, unknown>;
    expect(facade.getCard).toHaveBeenCalledWith('user-1', CARD_ID);
    expect(card).toMatchObject({
      cardId: CARD_ID,
      name: 'Visa Oro',
      accountId: ACCOUNT_ID,
      accountName: 'Ahorro',
      nextStatementDate: '2026-12-15',
      nextPaymentDueDate: '2027-01-05',
    });
    expect(card.balances).toEqual([
      {
        currency: 'DOP',
        balance: '500.00',
        creditLimit: '5000.00',
        availableCredit: '4500.00',
      },
    ]);

    const history = (await provider.execute(CONTEXT, 'finance_card_history', {
      cardId: CARD_ID,
      cursor: 'cursor-1',
    })) as { items: Record<string, unknown>[] };
    expect(facade.getCardHistory).toHaveBeenCalledWith('user-1', CARD_ID, {
      limit: 20,
      cursor: 'cursor-1',
    });
    expect(history.items[0]).toMatchObject({
      historyId: 'event-2',
      kind: 'CREDIT_LIMIT',
      amount: null,
      payload: { creditLimit: '5000.00' },
    });
  });

  it('devuelve el detalle de un presupuesto con su uso y sus categorías', async () => {
    const { provider, facade } = createProvider();
    facade.getBudget.mockResolvedValue({
      id: BUDGET_ID,
      name: 'Comida',
      categoryId: CATEGORY_ID,
      category: { name: 'Súper' },
      categories: [{ id: CATEGORY_ID, name: 'Súper' }],
      includeChildren: true,
      rollover: 'NONE',
      recurring: false,
      periodType: 'MONTHLY',
      periodStart: new Date('2026-12-01T00:00:00.000Z'),
      periodEnd: new Date('2026-12-31T00:00:00.000Z'),
      amountLimit: '8000.00',
      amountSpent: '2000.00',
      carriedOver: '0.00',
      effectiveLimit: '8000.00',
      alertThresholdPct: 80,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
      updatedAt: new Date('2026-12-02T00:00:00.000Z'),
    });

    const budget = (await provider.execute(CONTEXT, 'finance_budget_get', {
      budgetId: BUDGET_ID,
    })) as Record<string, unknown>;
    expect(facade.getBudget).toHaveBeenCalledWith('user-1', BUDGET_ID);
    expect(budget).toMatchObject({
      budgetId: BUDGET_ID,
      categoryName: 'Súper',
      amountLimit: '8000.00',
      amountSpent: '2000.00',
      percentUsed: 25,
      isOverLimit: false,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      categories: [{ categoryId: CATEGORY_ID, name: 'Súper' }],
    });
  });

  it('devuelve los movimientos de un presupuesto con su categoría', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_budget_transactions',
      { budgetId: BUDGET_ID, limit: 10 },
    )) as { items: Record<string, unknown>[] };

    expect(facade.getBudgetTransactions).toHaveBeenCalledWith(
      'user-1',
      BUDGET_ID,
      { limit: 10 },
    );
    expect(output.items[0]).toMatchObject({
      transactionId: TRANSACTION_ID,
      amount: '450.00',
      categoryName: 'Súper',
    });
  });

  it('lista las monedas disponibles y resuelve entidades como el REST', async () => {
    const { provider, facade, entities } = createProvider();
    entities.lookup.mockResolvedValue([
      {
        id: ACCOUNT_ID,
        name: 'Ahorro',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
      null,
    ]);

    const currencies = await provider.execute(
      CONTEXT,
      'finance_currency_list',
      {},
    );
    expect(facade.listCurrencies).toHaveBeenCalledWith();
    expect(currencies).toEqual({ currencies: ['DOP', 'EUR', 'USD'] });

    const refs = [
      { type: 'account', id: ACCOUNT_ID },
      { type: 'loan', id: UNKNOWN_ID },
    ];
    const lookup = (await provider.execute(CONTEXT, 'finance_entity_lookup', {
      refs,
    })) as { items: Record<string, unknown>[] };
    expect(entities.lookup).toHaveBeenCalledWith('user-1', refs);
    expect(lookup.items).toEqual([
      {
        id: ACCOUNT_ID,
        name: 'Ahorro',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      null,
    ]);
  });

  it('interpreta una entrada rápida sin crear ningún movimiento', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_quick_entry_parse',
      { text: 'gasté 500 en el súper ayer' },
    )) as Record<string, unknown>;

    expect(facade.parseQuickEntry).toHaveBeenCalledWith(
      'user-1',
      'gasté 500 en el súper ayer',
    );
    expect(output).toMatchObject({
      draft: {
        type: 'DEBIT',
        amount: '500.00',
        accountId: ACCOUNT_ID,
        merchant: 'Súper',
      },
      confidence: 0.9,
      missing: [],
    });
    expect(facade.createTransaction).not.toHaveBeenCalled();
    expect(facade.updateTransaction).not.toHaveBeenCalled();
    expect(facade.confirmTransaction).not.toHaveBeenCalled();
  });

  it('sugiere un comercio o devuelve null cuando no hay coincidencia', async () => {
    const { provider, facade } = createProvider();

    const found = await provider.execute(CONTEXT, 'finance_merchant_suggest', {
      merchant: 'Súper',
    });
    expect(facade.suggestMerchant).toHaveBeenCalledWith('user-1', 'Súper');
    expect(found).toEqual({
      suggestion: {
        merchantId: MERCHANT_ID,
        name: 'Súper Nacional',
        categoryId: CATEGORY_ID,
        categorySource: 'MANUAL',
      },
    });

    facade.suggestMerchant.mockResolvedValueOnce(null);
    await expect(
      provider.execute(CONTEXT, 'finance_merchant_suggest', {}),
    ).resolves.toEqual({ suggestion: null });
  });

  it('devuelve el detalle de un comercio y sus posibles duplicados', async () => {
    const { provider, facade } = createProvider();

    const merchant = (await provider.execute(CONTEXT, 'finance_merchant_get', {
      merchantId: MERCHANT_ID,
    })) as Record<string, unknown>;
    expect(facade.getMerchant).toHaveBeenCalledWith('user-1', MERCHANT_ID);
    expect(merchant).toMatchObject({
      merchantId: MERCHANT_ID,
      name: 'Súper Nacional',
      normalizedKey: 'super nacional',
      categorySource: 'MANUAL',
      monthSpend: '4500.00',
    });

    const duplicates = (await provider.execute(
      CONTEXT,
      'finance_merchant_duplicates',
      { merchantId: MERCHANT_ID },
    )) as { duplicates: Record<string, unknown>[] };
    expect(facade.listMerchantDuplicates).toHaveBeenCalledWith(
      'user-1',
      MERCHANT_ID,
    );
    expect(duplicates.duplicates).toEqual([
      expect.objectContaining({
        merchantId: OTHER_MERCHANT_ID,
        name: 'Súper Nacional SA',
        monthSpend: '300.00',
        reason: 'TRAILING_NUMBER',
      }),
    ]);
  });

  it('devuelve el detalle de un préstamo y su página de cuotas', async () => {
    const { provider, facade } = createProvider();

    const loan = (await provider.execute(CONTEXT, 'finance_loan_get', {
      loanId: LOAN_ID,
    })) as Record<string, unknown>;
    expect(facade.getLoan).toHaveBeenCalledWith('user-1', LOAN_ID);
    expect(loan).toMatchObject({
      loanId: LOAN_ID,
      currentBalance: '75000.00',
      rateType: 'FIXED',
      insuranceAmount: null,
      lateFeePolicy: null,
      isActive: true,
      createdAt: '2026-01-05T12:00:00.000Z',
    });

    const installments = (await provider.execute(
      CONTEXT,
      'finance_loan_installments',
      { loanId: LOAN_ID, limit: 1 },
    )) as { installments: Record<string, unknown>[] };
    expect(facade.listLoanInstallmentsPage).toHaveBeenCalledWith(
      'user-1',
      LOAN_ID,
      { limit: 1 },
    );
    expect(installments).toMatchObject({
      loanId: LOAN_ID,
      currency: 'DOP',
      totalInstallments: 24,
      paidInstallments: 5,
      hasMore: false,
      nextCursor: null,
    });
    expect(installments.installments[0]).toMatchObject({
      installmentId: '88888888-8888-4888-8888-888888888888',
      amount: '8500.00',
      dueDate: '2027-01-05',
    });
  });

  it('devuelve el detalle de una meta y su página de asignaciones', async () => {
    const { provider, facade } = createProvider();

    const goal = (await provider.execute(CONTEXT, 'finance_savings_goal_get', {
      savingsGoalId: SAVINGS_GOAL_ID,
    })) as Record<string, unknown>;
    expect(facade.getSavingsGoal).toHaveBeenCalledWith(
      'user-1',
      SAVINGS_GOAL_ID,
    );
    expect(goal).toMatchObject({
      savingsGoalId: SAVINGS_GOAL_ID,
      targetAmount: '5000.00',
      currentAmount: '1200.00',
      remainingAmount: '3800.00',
      accountName: 'Ahorro',
      completedAt: null,
      createdAt: '2026-11-01T12:00:00.000Z',
    });

    const allocations = (await provider.execute(
      CONTEXT,
      'finance_savings_goal_allocations',
      { savingsGoalId: SAVINGS_GOAL_ID },
    )) as { allocations: Record<string, unknown>[] };
    expect(facade.listSavingsGoalContributions).toHaveBeenCalledWith(
      'user-1',
      SAVINGS_GOAL_ID,
      { limit: 20 },
    );
    expect(allocations.allocations[0]).toMatchObject({
      allocationId: fakeAllocation().id,
      savingsGoalId: SAVINGS_GOAL_ID,
      amount: '300.00',
      kind: 'CONTRIBUTION',
      contributedAt: '2026-12-09T14:00:00.000Z',
    });
  });

  it('devuelve el detalle de una suscripción y su página de pagos', async () => {
    const { provider, facade } = createProvider();

    const subscription = (await provider.execute(
      CONTEXT,
      'finance_subscription_get',
      { subscriptionId: SUBSCRIPTION_ID },
    )) as Record<string, unknown>;
    expect(facade.getSubscription).toHaveBeenCalledWith(
      'user-1',
      SUBSCRIPTION_ID,
    );
    expect(subscription).toMatchObject({
      subscriptionId: SUBSCRIPTION_ID,
      name: 'Netflix',
      amount: '900.00',
      categoryName: 'Streaming',
      paymentMethod: {
        type: 'CARD',
        id: CARD_ID,
        name: 'Visa Oro',
        institution: 'Banco Uno',
        last4: '4242',
      },
      createdAt: fakeSubscription().createdAt,
    });

    const payments = (await provider.execute(
      CONTEXT,
      'finance_subscription_payments',
      { subscriptionId: SUBSCRIPTION_ID, limit: 5 },
    )) as { payments: Record<string, unknown>[] };
    expect(facade.listSubscriptionPayments).toHaveBeenCalledWith(
      'user-1',
      SUBSCRIPTION_ID,
      { limit: 5 },
    );
    expect(payments.payments[0]).toMatchObject({
      paymentId: PAYMENT_ID,
      amount: '900.00',
      currency: 'DOP',
      source: 'MANUAL',
      transactionId: TRANSACTION_ID,
      transaction: {
        transactionId: TRANSACTION_ID,
        merchant: 'Netflix',
        amount: '900.00',
      },
    });
  });

  it('rechaza una página fuera de rango antes de leer', async () => {
    const { provider, facade } = createProvider();
    const paginated = [
      ['finance_account_history', { accountId: ACCOUNT_ID }],
      ['finance_card_history', { cardId: CARD_ID }],
      ['finance_budget_transactions', { budgetId: BUDGET_ID }],
      ['finance_loan_installments', { loanId: LOAN_ID }],
      ['finance_savings_goal_allocations', { savingsGoalId: SAVINGS_GOAL_ID }],
      ['finance_subscription_payments', { subscriptionId: SUBSCRIPTION_ID }],
    ] as const;

    for (const [capabilityId, base] of paginated) {
      await expect(
        provider.execute(CONTEXT, capabilityId, { ...base, limit: 51 }),
      ).rejects.toThrow();
      await expect(
        provider.execute(CONTEXT, capabilityId, { ...base, limit: 0 }),
      ).rejects.toThrow();
    }

    expect(facade.getAccountHistory).not.toHaveBeenCalled();
    expect(facade.getCardHistory).not.toHaveBeenCalled();
    expect(facade.getBudgetTransactions).not.toHaveBeenCalled();
    expect(facade.listLoanInstallmentsPage).not.toHaveBeenCalled();
    expect(facade.listSavingsGoalContributions).not.toHaveBeenCalled();
    expect(facade.listSubscriptionPayments).not.toHaveBeenCalled();
  });

  it('responde no encontrado cuando el id es de otro usuario o no existe', async () => {
    const { provider, facade } = createProvider();
    const cases: Array<{
      capabilityId: string;
      args: Record<string, string>;
      code: string;
      prepare: () => void;
    }> = [
      {
        capabilityId: 'finance_account_get',
        args: { accountId: UNKNOWN_ID },
        code: 'ACCOUNT_OR_CARD_NOT_FOUND',
        prepare: () =>
          facade.getAccount.mockRejectedValue(new NotFoundException()),
      },
      {
        capabilityId: 'finance_account_history',
        args: { accountId: UNKNOWN_ID },
        code: 'ACCOUNT_OR_CARD_NOT_FOUND',
        prepare: () =>
          facade.getAccountHistory.mockRejectedValue(new NotFoundException()),
      },
      {
        capabilityId: 'finance_card_get',
        args: { cardId: UNKNOWN_ID },
        code: 'ACCOUNT_OR_CARD_NOT_FOUND',
        prepare: () =>
          facade.getCard.mockRejectedValue(new NotFoundException()),
      },
      {
        capabilityId: 'finance_card_history',
        args: { cardId: UNKNOWN_ID },
        code: 'ACCOUNT_OR_CARD_NOT_FOUND',
        prepare: () =>
          facade.getCardHistory.mockRejectedValue(new NotFoundException()),
      },
      {
        capabilityId: 'finance_budget_get',
        args: { budgetId: UNKNOWN_ID },
        code: 'BUDGET_NOT_FOUND',
        prepare: () =>
          facade.getBudget.mockRejectedValue(new NotFoundException()),
      },
      {
        capabilityId: 'finance_budget_transactions',
        args: { budgetId: UNKNOWN_ID },
        code: 'BUDGET_NOT_FOUND',
        prepare: () =>
          facade.getBudgetTransactions.mockRejectedValue(
            new NotFoundException(),
          ),
      },
      {
        capabilityId: 'finance_merchant_get',
        args: { merchantId: UNKNOWN_ID },
        code: 'MERCHANT_NOT_FOUND',
        prepare: () =>
          facade.getMerchant.mockRejectedValue(new NotFoundException()),
      },
      {
        capabilityId: 'finance_merchant_duplicates',
        args: { merchantId: UNKNOWN_ID },
        code: 'MERCHANT_NOT_FOUND',
        prepare: () =>
          facade.listMerchantDuplicates.mockRejectedValue(
            new NotFoundException(),
          ),
      },
      {
        capabilityId: 'finance_loan_get',
        args: { loanId: UNKNOWN_ID },
        code: 'LOAN_NOT_FOUND',
        prepare: () =>
          facade.getLoan.mockRejectedValue(new NotFoundException()),
      },
      {
        capabilityId: 'finance_loan_installments',
        args: { loanId: UNKNOWN_ID },
        code: 'LOAN_NOT_FOUND',
        prepare: () =>
          facade.getLoan.mockRejectedValue(new NotFoundException()),
      },
      {
        capabilityId: 'finance_savings_goal_get',
        args: { savingsGoalId: UNKNOWN_ID },
        code: 'SAVINGS_GOAL_NOT_FOUND',
        prepare: () =>
          facade.getSavingsGoal.mockRejectedValue(new NotFoundException()),
      },
      {
        capabilityId: 'finance_savings_goal_allocations',
        args: { savingsGoalId: UNKNOWN_ID },
        code: 'SAVINGS_GOAL_NOT_FOUND',
        prepare: () =>
          facade.listSavingsGoalContributions.mockRejectedValue(
            new NotFoundException(),
          ),
      },
      {
        capabilityId: 'finance_subscription_get',
        args: { subscriptionId: UNKNOWN_ID },
        code: 'SUBSCRIPTION_NOT_FOUND',
        prepare: () =>
          facade.getSubscription.mockRejectedValue(new NotFoundException()),
      },
      {
        capabilityId: 'finance_subscription_payments',
        args: { subscriptionId: UNKNOWN_ID },
        code: 'SUBSCRIPTION_NOT_FOUND',
        prepare: () =>
          facade.listSubscriptionPayments.mockRejectedValue(
            new NotFoundException(),
          ),
      },
    ];

    for (const testCase of cases) {
      testCase.prepare();
      await expect(
        provider.execute(CONTEXT, testCase.capabilityId, testCase.args),
      ).rejects.toMatchObject({ code: testCase.code });
    }
  });
});
