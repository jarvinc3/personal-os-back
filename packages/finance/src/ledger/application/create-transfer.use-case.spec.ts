import type { DomainEventRelay } from '@personal-os/contracts';
import type { ResolveAmountsUseCase } from '../../fx/application/resolve-amounts.use-case';
import type { ResolveUserBaseCurrencyUseCase } from '../../fx/application/resolve-user-base-currency';
import { CreateTransferUseCase } from './create-transfer.use-case';
import type { LedgerWriteRepositoryPort } from './ports/ledger-write.repository.port';
import type { LedgerQueryRepositoryPort } from './ports/ledger-query.repository.port';

describe('CreateTransferUseCase', () => {
  const createTransfer = jest.fn();
  const findAccountById = jest
    .fn()
    .mockImplementation((id: string) =>
      Promise.resolve({ id, currency: 'DOP' }),
    );

  const findIncompleteSavingsGoalIdsByAccount = jest.fn().mockResolvedValue([]);
  const repo = {
    createTransfer,
    findAccountById,
    findIncompleteSavingsGoalIdsByAccount,
  } as unknown as LedgerWriteRepositoryPort & LedgerQueryRepositoryPort;

  const execute = jest.fn().mockResolvedValue({
    amount: 50,
    currency: 'DOP',
    ledgerAmount: 50,
    ledgerCurrency: 'DOP',
    amountBaseCurrency: 50,
    exchangeRate: 1,
  });
  const resolveTransferDestination = jest.fn().mockResolvedValue({
    amounts: {
      amount: 50,
      currency: 'DOP',
      ledgerAmount: 50,
      ledgerCurrency: 'DOP',
      amountBaseCurrency: 50,
      exchangeRate: 1,
    },
    estimated: false,
  });
  const resolveAmounts = {
    execute,
    resolveTransferDestination,
  } as unknown as ResolveAmountsUseCase;
  const wake = jest.fn();
  const relay = {
    wake,
  } as unknown as DomainEventRelay;
  const baseCurrency = {
    execute: jest.fn().mockResolvedValue('DOP'),
  } as unknown as ResolveUserBaseCurrencyUseCase;

  const useCase = new CreateTransferUseCase(
    repo,
    repo,
    resolveAmounts,
    baseCurrency,
    relay,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    findIncompleteSavingsGoalIdsByAccount.mockResolvedValue([]);
    createTransfer.mockResolvedValue({
      transferGroupId: 'grp-1',
      debit: {
        id: 'd1',
        accountId: 'a1',
        cardId: null,
        type: 'DEBIT',
        amount: 50,
        ledgerAmount: 50,
        amountBaseCurrency: 50,
        currency: 'DOP',
        ledgerCurrency: 'DOP',
        exchangeRate: 1,
        merchant: null,
        description: null,
        notes: null,
        categoryId: null,
        status: 'CONFIRMED',
        source: 'MANUAL',
        transferGroupId: 'grp-1',
        linkedTransactionId: null,
        transactionDate: new Date(),
        createdAt: new Date(),
        userId: 'user-1',
      },
      credit: {
        id: 'c1',
        accountId: 'a2',
        cardId: null,
        type: 'CREDIT',
        amount: 50,
        ledgerAmount: 50,
        amountBaseCurrency: 50,
        currency: 'DOP',
        ledgerCurrency: 'DOP',
        exchangeRate: 1,
        merchant: null,
        description: null,
        notes: null,
        categoryId: null,
        status: 'CONFIRMED',
        source: 'MANUAL',
        transferGroupId: 'grp-1',
        linkedTransactionId: null,
        transactionDate: new Date(),
        createdAt: new Date(),
        userId: 'user-1',
      },
    });
  });

  it('resolves FX for both legs and creates transfer', async () => {
    const createdTransfer = await useCase.execute('user-1', {
      fromAccountId: 'a1',
      toAccountId: 'a2',
      amount: 50,
      transactionDate: '2026-08-01',
    });
    expect(createdTransfer.transferGroupId).toBe('grp-1');
    expect(execute.mock.calls).toHaveLength(1);
    expect(resolveTransferDestination).toHaveBeenCalledWith(
      expect.objectContaining({ sourceAmount: 50, sourceCurrency: 'DOP' }),
    );
    expect(createTransfer).toHaveBeenCalled();
    expect(wake).toHaveBeenCalled();
  });

  it('suggests the only incomplete goal linked to the destination account', async () => {
    findIncompleteSavingsGoalIdsByAccount.mockResolvedValue(['goal-9']);

    const createdTransfer = await useCase.execute('user-1', {
      fromAccountId: 'a1',
      toAccountId: 'a2',
      amount: 50,
      transactionDate: '2026-08-01',
    });

    expect(findIncompleteSavingsGoalIdsByAccount).toHaveBeenCalledWith(
      'user-1',
      'a2',
    );
    expect(createdTransfer.suggestGoalId).toBe('goal-9');
    expect(createdTransfer.suggestGoalIds).toBeUndefined();
  });

  it('returns every incomplete goal in order when the destination account has several', async () => {
    findIncompleteSavingsGoalIdsByAccount.mockResolvedValue([
      'goal-older',
      'goal-newer',
    ]);

    const createdTransfer = await useCase.execute('user-1', {
      fromAccountId: 'a1',
      toAccountId: 'a2',
      amount: 50,
      transactionDate: '2026-08-01',
    });

    expect(createdTransfer.suggestGoalId).toBeUndefined();
    expect(createdTransfer.suggestGoalIds).toEqual([
      'goal-older',
      'goal-newer',
    ]);
  });

  it('omits goal suggestions when the destination account has no incomplete goals', async () => {
    const createdTransfer = await useCase.execute('user-1', {
      fromAccountId: 'a1',
      toAccountId: 'a2',
      amount: 50,
      transactionDate: '2026-08-01',
    });

    expect(createdTransfer.suggestGoalId).toBeUndefined();
    expect(createdTransfer.suggestGoalIds).toBeUndefined();
  });

  it('resolves a third amount for the fee', async () => {
    await useCase.execute('user-1', {
      fromAccountId: 'a1',
      toAccountId: 'a2',
      amount: 50,
      transactionDate: '2026-08-01',
      fee: { amount: 5 },
    });

    expect(execute.mock.calls).toHaveLength(2);
    const transferInput = createTransfer.mock.calls[0][0] as {
      feeAmounts?: unknown;
    };
    expect(transferInput.feeAmounts).toBeDefined();
  });
});
