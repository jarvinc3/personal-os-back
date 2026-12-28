import type { DomainEventRelay } from '@personal-os/contracts';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { ResolveAmountsUseCase } from '../../fx/application/resolve-amounts.use-case';
import type { ResolveUserBaseCurrencyUseCase } from '../../fx/application/resolve-user-base-currency';
import type { LedgerWriteRepositoryPort } from './ports/ledger-write.repository.port';
import type { LedgerQueryRepositoryPort } from './ports/ledger-query.repository.port';
import { AdjustBalanceUseCase } from './adjust-balance.use-case';

function build() {
  const findBalanceAdjustmentTarget = jest.fn();
  const createBalanceAdjustment = jest.fn();
  const resolveAmountsExecute = jest.fn().mockResolvedValue({
    amount: 50,
    currency: 'DOP',
    ledgerAmount: 50,
    ledgerCurrency: 'DOP',
    amountBaseCurrency: 50,
    exchangeRate: 1,
  });
  const repo = {
    findBalanceAdjustmentTarget,
    createBalanceAdjustment,
  } as unknown as LedgerWriteRepositoryPort & LedgerQueryRepositoryPort;
  const resolveAmounts = {
    execute: resolveAmountsExecute,
  } as unknown as ResolveAmountsUseCase;
  const baseCurrency = {
    execute: jest.fn().mockResolvedValue('DOP'),
  } as unknown as ResolveUserBaseCurrencyUseCase;
  const relay = {
    wake: jest.fn(),
  } as unknown as DomainEventRelay;
  const useCase = new AdjustBalanceUseCase(
    repo,
    repo,
    resolveAmounts,
    baseCurrency,
    relay,
  );
  return {
    useCase,
    findBalanceAdjustmentTarget,
    createBalanceAdjustment,
    resolveAmountsExecute,
  };
}

describe('AdjustBalanceUseCase', () => {
  it('posts a positive adjustment when the target is higher', async () => {
    const harness = build();
    harness.findBalanceAdjustmentTarget.mockResolvedValue({
      accountId: 'acc-1',
      cardId: null,
      currency: 'DOP',
      currentBalance: 100,
    });
    harness.createBalanceAdjustment.mockResolvedValue({
      transaction: {
        id: 'tx-1',
        userId: 'user-1',
        accountId: 'acc-1',
        cardId: null,
        type: 'ADJUSTMENT',
        amount: 50,
        ledgerAmount: 50,
        amountBaseCurrency: 50,
        currency: 'DOP',
        ledgerCurrency: 'DOP',
        exchangeRate: 1,
        merchant: null,
        description: 'Reajuste de saldo',
        notes: null,
        categoryId: null,
        status: 'CONFIRMED',
        source: 'MANUAL',
        transferGroupId: null,
        linkedTransactionId: null,
        transactionDate: new Date(),
        createdAt: new Date(),
      },
      budgetSnapshots: [],
    });

    const result = await harness.useCase.execute('user-1', {
      accountId: 'acc-1',
      balance: 150,
    });

    expect(harness.createBalanceAdjustment).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        accountId: 'acc-1',
        cardId: null,
        amounts: expect.objectContaining({
          amount: 50,
          ledgerAmount: 50,
        }),
      }),
    );
    expect(result.adjusted).toBe(true);
    expect(result.balance).toBe(150);
  });

  it('stores a negative ledger amount when the target is lower', async () => {
    const harness = build();
    harness.findBalanceAdjustmentTarget.mockResolvedValue({
      accountId: null,
      cardId: 'card-1',
      currency: 'USD',
      currentBalance: 80,
    });
    harness.createBalanceAdjustment.mockResolvedValue({
      transaction: {
        id: 'tx-2',
        userId: 'user-1',
        accountId: null,
        cardId: 'card-1',
        type: 'ADJUSTMENT',
        amount: 30,
        ledgerAmount: -30,
        amountBaseCurrency: 30,
        currency: 'USD',
        ledgerCurrency: 'USD',
        exchangeRate: 1,
        merchant: null,
        description: 'Reajuste de saldo',
        notes: null,
        categoryId: null,
        status: 'CONFIRMED',
        source: 'MANUAL',
        transferGroupId: null,
        linkedTransactionId: null,
        transactionDate: new Date(),
        createdAt: new Date(),
      },
      budgetSnapshots: [],
    });

    await harness.useCase.execute('user-1', {
      cardId: 'card-1',
      currency: 'USD',
      balance: 50,
    });

    expect(harness.resolveAmountsExecute).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 30, currency: 'USD' }),
    );
    expect(harness.createBalanceAdjustment).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        amounts: expect.objectContaining({ ledgerAmount: -30 }),
      }),
    );
  });

  it('does not create a movement when the balance already matches', async () => {
    const harness = build();
    harness.findBalanceAdjustmentTarget.mockResolvedValue({
      accountId: 'acc-1',
      cardId: null,
      currency: 'DOP',
      currentBalance: 40,
    });

    const result = await harness.useCase.execute('user-1', {
      accountId: 'acc-1',
      balance: 40,
    });

    expect(harness.createBalanceAdjustment).not.toHaveBeenCalled();
    expect(result).toEqual({
      adjusted: false,
      balance: 40,
      transaction: null,
    });
  });

  it('rejects a missing target and a request with both instruments', async () => {
    const harness = build();
    harness.findBalanceAdjustmentTarget.mockResolvedValue(null);

    await expect(
      harness.useCase.execute('user-1', { accountId: 'missing', balance: 1 }),
    ).rejects.toBeInstanceOf(NotFoundException);

    await expect(
      harness.useCase.execute('user-1', {
        accountId: 'acc-1',
        cardId: 'card-1',
        balance: 1,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('records an investment gain as Rendimiento with RETURN kind', async () => {
    const harness = build();
    harness.findBalanceAdjustmentTarget.mockResolvedValue({
      accountId: 'acc-1',
      cardId: null,
      accountType: 'INVESTMENT',
      currency: 'DOP',
      currentBalance: 10000,
    });
    harness.createBalanceAdjustment.mockResolvedValue(
      adjustmentResult({
        adjustmentKind: 'RETURN',
        description: 'Rendimiento',
      }),
    );

    const result = await harness.useCase.execute('user-1', {
      accountId: 'acc-1',
      balance: 10200,
      kind: 'RETURN',
    });

    expect(harness.resolveAmountsExecute).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 200, currency: 'DOP' }),
    );
    expect(harness.createBalanceAdjustment).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        accountId: 'acc-1',
        description: 'Rendimiento',
        adjustmentKind: 'RETURN',
        amounts: expect.objectContaining({ ledgerAmount: 200 }),
      }),
    );
    expect(result).toMatchObject({ adjusted: true, balance: 10200 });
    expect(result.transaction).toMatchObject({
      adjustmentKind: 'RETURN',
      description: 'Rendimiento',
    });
  });

  it('records an investment drop as Pérdida with LOSS kind', async () => {
    const harness = build();
    harness.findBalanceAdjustmentTarget.mockResolvedValue({
      accountId: 'acc-1',
      cardId: null,
      accountType: 'INVESTMENT',
      currency: 'DOP',
      currentBalance: 10000,
    });
    harness.createBalanceAdjustment.mockResolvedValue(
      adjustmentResult({ adjustmentKind: 'LOSS', description: 'Pérdida' }),
    );

    await harness.useCase.execute('user-1', {
      accountId: 'acc-1',
      balance: 9800,
      kind: 'LOSS',
    });

    expect(harness.createBalanceAdjustment).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        description: 'Pérdida',
        adjustmentKind: 'LOSS',
        amounts: expect.objectContaining({ ledgerAmount: -200 }),
      }),
    );
  });

  it('keeps an investment correction when kind is omitted', async () => {
    const harness = build();
    harness.findBalanceAdjustmentTarget.mockResolvedValue({
      accountId: 'acc-1',
      cardId: null,
      accountType: 'INVESTMENT',
      currency: 'DOP',
      currentBalance: 100,
    });
    harness.createBalanceAdjustment.mockResolvedValue(adjustmentResult());

    await harness.useCase.execute('user-1', {
      accountId: 'acc-1',
      balance: 150,
      description: 'Corrección manual',
    });

    expect(harness.createBalanceAdjustment).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ description: 'Corrección manual' }),
    );
    expect(
      harness.createBalanceAdjustment.mock.calls[0]?.[1],
    ).not.toHaveProperty('adjustmentKind');
  });

  it('rejects kind on bank accounts and cards', async () => {
    const harness = build();
    harness.findBalanceAdjustmentTarget.mockResolvedValueOnce({
      accountId: 'acc-1',
      cardId: null,
      accountType: 'SAVINGS',
      currency: 'DOP',
      currentBalance: 100,
    });

    await expect(
      harness.useCase.execute('user-1', {
        accountId: 'acc-1',
        balance: 150,
        kind: 'RETURN',
      }),
    ).rejects.toMatchObject({
      response: { code: 'ADJUSTMENT_RETURN_NOT_ALLOWED' },
    });

    harness.findBalanceAdjustmentTarget.mockResolvedValueOnce({
      accountId: null,
      cardId: 'card-1',
      accountType: null,
      currency: 'DOP',
      currentBalance: 100,
    });

    await expect(
      harness.useCase.execute('user-1', {
        cardId: 'card-1',
        currency: 'DOP',
        balance: 150,
        kind: 'RETURN',
      }),
    ).rejects.toMatchObject({
      response: { code: 'ADJUSTMENT_RETURN_NOT_ALLOWED' },
    });
    expect(harness.createBalanceAdjustment).not.toHaveBeenCalled();
  });

  it('rejects a kind that does not match the balance direction', async () => {
    const harness = build();
    harness.findBalanceAdjustmentTarget.mockResolvedValue({
      accountId: 'acc-1',
      cardId: null,
      accountType: 'INVESTMENT',
      currency: 'DOP',
      currentBalance: 1000,
    });

    await expect(
      harness.useCase.execute('user-1', {
        accountId: 'acc-1',
        balance: 900,
        kind: 'RETURN',
      }),
    ).rejects.toMatchObject({
      response: { code: 'ADJUSTMENT_RETURN_SIGN_MISMATCH' },
    });
    await expect(
      harness.useCase.execute('user-1', {
        accountId: 'acc-1',
        balance: 1100,
        kind: 'LOSS',
      }),
    ).rejects.toMatchObject({
      response: { code: 'ADJUSTMENT_RETURN_SIGN_MISMATCH' },
    });
    expect(harness.createBalanceAdjustment).not.toHaveBeenCalled();
  });
});

function adjustmentResult(
  overrides: {
    adjustmentKind?: 'RETURN' | 'LOSS';
    description?: string;
  } = {},
) {
  return {
    transaction: {
      id: 'tx-adjustment',
      userId: 'user-1',
      accountId: 'acc-1',
      cardId: null,
      type: 'ADJUSTMENT',
      adjustmentKind: overrides.adjustmentKind ?? null,
      amount: 200,
      ledgerAmount: 200,
      amountBaseCurrency: 200,
      currency: 'DOP',
      ledgerCurrency: 'DOP',
      exchangeRate: 1,
      merchant: null,
      description: overrides.description ?? 'Reajuste de saldo',
      notes: null,
      categoryId: null,
      status: 'CONFIRMED',
      source: 'MANUAL',
      transferGroupId: null,
      linkedTransactionId: null,
      transactionDate: new Date(),
      createdAt: new Date(),
    },
    budgetSnapshots: [],
  };
}
