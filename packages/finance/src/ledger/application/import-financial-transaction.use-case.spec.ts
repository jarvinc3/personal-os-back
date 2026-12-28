import {
  ImportFinancialTransactionUseCase,
  type ImportFinancialMovementInput,
} from './import-financial-transaction.use-case';

const movement: ImportFinancialMovementInput = {
  accountId: 'account-1',
  importReference: 'signal-1',
  amount: 100,
  currency: 'DOP',
  merchant: null,
  description: 'Transferencia',
  transactionDate: new Date('2026-11-01T00:00:00.000Z'),
  status: 'CONFIRMED',
};

type TransferLegCommand = {
  type?: string;
  legRole?: string;
  categoryId?: string | null;
  cardId?: string;
  transferGroupId?: string;
};

function setup() {
  const useCase = new ImportFinancialTransactionUseCase(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  const execute = jest
    .spyOn(useCase, 'execute')
    .mockResolvedValue({ id: 'transaction-1' } as never);
  return { useCase, execute };
}

describe('ImportFinancialTransactionUseCase merchant kind', () => {
  it('resolves the merchant with the imported movement type', async () => {
    const repo = {
      findAccountById: jest
        .fn()
        .mockResolvedValue({ id: 'account-1', currency: 'DOP' }),
      createImportedTransaction: jest
        .fn()
        .mockResolvedValue({ id: 'transaction-1' }),
    };
    const resolveAmounts = {
      execute: jest.fn().mockResolvedValue({
        amount: 100,
        currency: 'DOP',
        ledgerAmount: 100,
        ledgerCurrency: 'DOP',
        amountBaseCurrency: 100,
        exchangeRate: 1,
      }),
    };
    const merchants = {
      resolve: jest.fn().mockResolvedValue({
        id: 'merchant-origin',
        categoryId: null,
      }),
    };
    const useCase = new ImportFinancialTransactionUseCase(
      repo as never,
      repo as never,
      repo as never,
      resolveAmounts as never,
      { execute: jest.fn().mockResolvedValue('DOP') } as never,
      { wake: jest.fn() },
      merchants as never,
    );

    await useCase.execute('user-1', {
      ...movement,
      type: 'CREDIT',
      merchant: 'Nomina',
    });

    expect(merchants.resolve).toHaveBeenCalledWith(
      expect.objectContaining({
        rawName: 'Nomina',
        transactionType: 'CREDIT',
      }),
    );
    expect(repo.createImportedTransaction).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ merchantId: 'merchant-origin' }),
    );
  });
});

describe('ImportFinancialTransactionUseCase unpaired transfers', () => {
  it('marks a transfer out as a source leg with a new group and no category', async () => {
    const { useCase, execute } = setup();

    await useCase.executeUnpairedTransfer('user-1', {
      ...movement,
      type: 'DEBIT',
    });

    const command = execute.mock.calls[0][1] as TransferLegCommand;
    expect(command).toMatchObject({
      type: 'DEBIT',
      legRole: 'SOURCE',
      categoryId: null,
    });
    expect(command.cardId).toBeUndefined();
    expect(typeof command.transferGroupId).toBe('string');
    expect(command.transferGroupId).not.toHaveLength(0);
  });

  it('marks a transfer in as a destination leg', async () => {
    const { useCase, execute } = setup();

    await useCase.executeUnpairedTransfer('user-1', {
      ...movement,
      type: 'CREDIT',
    });

    const command = execute.mock.calls[0][1] as TransferLegCommand;
    expect(command).toMatchObject({
      legRole: 'DESTINATION',
      categoryId: null,
    });
  });

  it('gives each unpaired leg its own transfer group', async () => {
    const { useCase, execute } = setup();

    await useCase.executeUnpairedTransfer('user-1', {
      ...movement,
      type: 'DEBIT',
    });
    await useCase.executeUnpairedTransfer('user-1', {
      ...movement,
      type: 'CREDIT',
    });

    const first = execute.mock.calls[0][1] as TransferLegCommand;
    const second = execute.mock.calls[1][1] as TransferLegCommand;
    expect(first.transferGroupId).not.toBe(second.transferGroupId);
  });

  it('records the FX rate date and base rate in the imported metadata', async () => {
    const repo = {
      findAccountById: jest
        .fn()
        .mockResolvedValue({ id: 'account-1', currency: 'DOP' }),
      createImportedTransaction: jest
        .fn()
        .mockResolvedValue({ id: 'transaction-1' }),
    };
    const resolveAmounts = {
      execute: jest.fn().mockResolvedValue({
        amount: 59.99,
        currency: 'USD',
        ledgerAmount: 3627.09,
        ledgerCurrency: 'DOP',
        amountBaseCurrency: 3627.09,
        exchangeRate: 60.4617,
        exchangeRateDate: '2026-11-06',
        baseExchangeRate: 60.4617,
        baseExchangeRateDate: '2026-11-06',
      }),
    };
    const useCase = new ImportFinancialTransactionUseCase(
      repo as never,
      repo as never,
      repo as never,
      resolveAmounts as never,
      { execute: jest.fn().mockResolvedValue('DOP') },
      { wake: jest.fn() },
      { resolve: jest.fn() } as never,
    );

    await useCase.execute('user-1', {
      ...movement,
      currency: 'USD',
      aiMetadata: { signalId: 'signal-1' },
    });

    expect(repo.createImportedTransaction).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        aiMetadata: expect.objectContaining({
          signalId: 'signal-1',
          exchangeRateDate: '2026-11-06',
          baseExchangeRate: 60.4617,
          baseExchangeRateDate: '2026-11-06',
        }),
      }),
    );
  });

  it('records the source and destination rates on an ATM transfer', async () => {
    const fromAmounts = {
      amount: 100,
      currency: 'DOP',
      ledgerAmount: 100,
      ledgerCurrency: 'DOP',
      amountBaseCurrency: 100,
      exchangeRate: 1,
      exchangeRateDate: '2026-11-06',
      baseExchangeRate: 1,
      baseExchangeRateDate: '2026-11-06',
    };
    const toAmounts = {
      ...fromAmounts,
      exchangeRateDate: '2026-11-07',
      baseExchangeRateDate: '2026-11-07',
    };
    const repo = {
      findAccountById: jest
        .fn()
        .mockImplementation((id: string) =>
          Promise.resolve({ id, currency: 'DOP' }),
        ),
      createTransfer: jest.fn().mockResolvedValue({ id: 'transfer-1' }),
    };
    const resolveAmounts = {
      execute: jest.fn().mockResolvedValue(fromAmounts),
      resolveTransferDestination: jest
        .fn()
        .mockResolvedValue({ amounts: toAmounts, estimated: false }),
    };
    const useCase = new ImportFinancialTransactionUseCase(
      repo as never,
      repo as never,
      repo as never,
      resolveAmounts as never,
      { execute: jest.fn().mockResolvedValue('DOP') },
      { wake: jest.fn() },
      { resolve: jest.fn() } as never,
    );

    await useCase.executeAtmWithdrawal('user-1', {
      ...movement,
      cashAccountId: 'cash-1',
      aiMetadata: { signalId: 'signal-1' },
    });

    expect(repo.createTransfer).toHaveBeenCalledWith(
      expect.objectContaining({
        command: expect.objectContaining({
          aiMetadata: expect.objectContaining({
            signalId: 'signal-1',
            exchangeRateDate: '2026-11-06',
            baseExchangeRateDate: '2026-11-06',
            destinationExchangeRateDate: '2026-11-07',
            destinationBaseExchangeRateDate: '2026-11-07',
          }),
        }),
      }),
    );
  });

  it('records the rate metadata on the ATM counterpart completed from an expense', async () => {
    const amounts = {
      amount: 59.99,
      currency: 'USD',
      ledgerAmount: 3627.09,
      ledgerCurrency: 'DOP',
      amountBaseCurrency: 3627.09,
      exchangeRate: 60.4617,
      exchangeRateDate: '2026-11-06',
      baseExchangeRate: 60.4617,
      baseExchangeRateDate: '2026-11-06',
    };
    const repo = {
      findAccountById: jest
        .fn()
        .mockResolvedValue({ id: 'cash-1', currency: 'DOP' }),
      addImportedTransferCounterpart: jest
        .fn()
        .mockResolvedValue({ id: 'counterpart-1' }),
    };
    const resolveAmounts = {
      execute: jest.fn().mockResolvedValue(amounts),
    };
    const useCase = new ImportFinancialTransactionUseCase(
      repo as never,
      repo as never,
      repo as never,
      resolveAmounts as never,
      { execute: jest.fn().mockResolvedValue('DOP') },
      { wake: jest.fn() },
      { resolve: jest.fn() } as never,
    );

    await useCase.completeAtmFromExpense('user-1', 'expense-1', 'cash-1', {
      amount: 59.99,
      currency: 'USD',
      transactionDate: new Date('2026-11-08T12:00:00.000Z'),
      description: 'Retiro en cajero',
      notes: null,
      status: 'CONFIRMED',
    });

    expect(repo.addImportedTransferCounterpart).toHaveBeenCalledWith(
      'user-1',
      'expense-1',
      expect.objectContaining({
        aiMetadata: expect.objectContaining({
          exchangeRateDate: '2026-11-06',
          baseExchangeRate: 60.4617,
          baseExchangeRateDate: '2026-11-06',
        }),
      }),
    );
  });
});

describe('ImportFinancialTransactionUseCase imported transfers', () => {
  function setupImportedTransfer() {
    const write = {
      createImportedTransfer: jest.fn().mockResolvedValue({
        kind: 'created',
        transferGroupId: 'transfer-group-1',
        sourceTransactionId: 'debit-1',
        destinationTransactionId: 'credit-1',
      }),
    };
    const resolveAmounts = {
      execute: jest.fn().mockResolvedValue({
        amount: 500,
        currency: 'DOP',
        ledgerAmount: 500,
        ledgerCurrency: 'DOP',
        amountBaseCurrency: 500,
        exchangeRate: 1,
      }),
      resolveTransferDestination: jest.fn().mockResolvedValue({
        amounts: {
          amount: 500,
          currency: 'DOP',
          ledgerAmount: 500,
          ledgerCurrency: 'DOP',
          amountBaseCurrency: 500,
          exchangeRate: 1,
        },
        estimated: false,
      }),
    };
    const relay = { wake: jest.fn() };
    const useCase = new ImportFinancialTransactionUseCase(
      write as never,
      {} as never,
      write as never,
      resolveAmounts as never,
      { execute: jest.fn().mockResolvedValue('DOP') } as never,
      relay,
      {} as never,
    );
    return { useCase, write, resolveAmounts, relay };
  }

  it('writes the destination conversion and keeps the email references', async () => {
    const { useCase, write, resolveAmounts, relay } = setupImportedTransfer();

    await expect(
      useCase.executeImportedTransfer('user-1', {
        sourceAccountId: 'bank-1',
        sourceAccountCurrency: 'DOP',
        destinationAccountId: 'investment-1',
        destinationAccountCurrency: 'USD',
        amount: 500,
        currency: 'DOP',
        transactionDate: new Date('2026-12-11T11:54:01.000Z'),
        externalReference: 'REF-1',
        importReference: 'email-message-1',
        aiMetadata: { signalId: 'email-message-1' },
        description: 'Aporte Alcanza',
        notes: null,
        status: 'CONFIRMED',
      }),
    ).resolves.toMatchObject({
      kind: 'created',
      sourceTransactionId: 'debit-1',
    });

    expect(resolveAmounts.resolveTransferDestination).toHaveBeenCalledWith({
      sourceAmount: 500,
      sourceCurrency: 'DOP',
      destinationCurrency: 'USD',
      baseCurrency: 'DOP',
      transactionDate: new Date('2026-12-11T11:54:01.000Z'),
    });
    expect(write.createImportedTransfer).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        incoming: {
          fromAccountId: 'bank-1',
          toAccountId: 'investment-1',
          amount: 500,
          currency: 'DOP',
          transactionDate: new Date('2026-12-11T11:54:01.000Z'),
          bankReference: 'REF-1',
        },
        command: expect.objectContaining({
          fromAccountId: 'bank-1',
          toAccountId: 'investment-1',
          source: 'EMAIL',
          fromImportReference: 'email-message-1',
          externalReference: 'REF-1',
          description: 'Aporte Alcanza',
          status: 'CONFIRMED',
        }),
      }),
    );
    expect(relay.wake).toHaveBeenCalledTimes(1);
  });
});
