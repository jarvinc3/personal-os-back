import { NotFoundException } from '@nestjs/common';
import type {
  AiActionUndoInput,
  AiCapabilityDefinition,
  AiExecutionContext,
} from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  ACCOUNT_ID,
  CARD_ID,
  CATEGORY_ID,
  OTHER_ACCOUNT_ID,
  TRANSACTION_ID,
  UNKNOWN_ID,
  asFacade,
  createFakeFacade,
  fakeTransaction,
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
      user: { findUnique: jest.fn().mockResolvedValue({ timezone: 'UTC' }) },
    } as never,
    { lookup: jest.fn() } as never,
    asFacade(facade),
  );
  return { provider, facade };
}

function definitionOf(
  provider: FinanceAiCapabilities,
  capabilityId: string,
): AiCapabilityDefinition {
  const definition = provider
    .describe()
    .find((candidate) => candidate.id === capabilityId);
  if (!definition?.handler || !definition.undo || !definition.undoCheck) {
    throw new Error(`Finance no declara ${capabilityId} con su inversa`);
  }
  return definition;
}

function undoInput(
  payload: Record<string, unknown>,
  appliedResult: Record<string, unknown> | null,
): AiActionUndoInput {
  return { payload, appliedResult, executedAt: new Date() };
}

describe('escrituras de Finanzas para el agente', () => {
  it('declara un título, la reversibilidad y su inversa en cada escritura nueva', () => {
    const { provider } = createProvider();
    const writes = provider
      .describe()
      .filter(
        (definition) =>
          definition.effect === 'WRITE' &&
          definition.id !== 'finance_budget_update_limit',
      );

    expect(writes.map((definition) => definition.id)).toEqual(
      expect.arrayContaining([
        'finance_transaction_create',
        'finance_transaction_update',
        'finance_transaction_confirm',
        'finance_transfer_create',
        'finance_card_payment_create',
        'finance_balance_adjust',
        'finance_category_create',
        'finance_budget_create',
      ]),
    );
    for (const definition of writes.filter(
      (candidate) => candidate.reversibility === 'REVERSIBLE',
    )) {
      expect(definition.title).toBeTruthy();
      expect(definition.reversibility).toBe('REVERSIBLE');
      // Una acción reversible deshace el cambio o declara por qué el historial
      // no ofrece el botón; nunca queda en el medio.
      if (definition.undoOffered === false) {
        expect(definition.undo).toBeUndefined();
        expect(definition.undoCheck).toBeUndefined();
        continue;
      }
      expect(typeof definition.undo).toBe('function');
      expect(typeof definition.undoCheck).toBe('function');
    }
  });

  it('registra el gasto con origen AI y sin inventar ids', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_transaction_create',
      {
        type: 'DEBIT',
        amount: '450',
        accountId: ACCOUNT_ID,
        transactionDate: '2026-12-05',
        merchant: 'Súper',
        categoryId: CATEGORY_ID,
      },
    )) as Record<string, unknown>;

    expect(facade.createTransaction).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        accountId: ACCOUNT_ID,
        type: 'DEBIT',
        amount: 450,
        transactionDate: expect.stringMatching(/^2026-12-05T/),
        merchant: 'Súper',
        categoryId: CATEGORY_ID,
      }),
      'AI',
    );
    expect(output.transactionId).toBe(TRANSACTION_ID);
  });

  it('responde no encontrado con una cuenta o tarjeta ajena y no escribe nada', async () => {
    const { provider, facade } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'finance_transaction_create', {
        type: 'DEBIT',
        amount: '450',
        accountId: UNKNOWN_ID,
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_OR_CARD_NOT_FOUND' });
    await expect(
      provider.execute(CONTEXT, 'finance_transaction_create', {
        type: 'DEBIT',
        amount: '450',
        cardId: UNKNOWN_ID,
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_OR_CARD_NOT_FOUND' });
    expect(facade.createTransaction).not.toHaveBeenCalled();
  });

  it('rechaza una categoría de ingreso en un gasto', async () => {
    const { provider, facade } = createProvider();
    facade.listCategories.mockResolvedValue([
      {
        id: CATEGORY_ID,
        name: 'Sueldo',
        type: 'INCOME',
        parentId: null,
        isSystem: false,
      },
    ] as never);

    await expect(
      provider.execute(CONTEXT, 'finance_transaction_create', {
        type: 'DEBIT',
        amount: '450',
        accountId: ACCOUNT_ID,
        categoryId: CATEGORY_ID,
      }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_INVALID_ARGUMENTS' });
  });

  it('categoriza solo los campos pedidos y guarda los valores anteriores', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockResolvedValue(
      fakeTransaction({ categoryId: null, merchant: 'Súper' }),
    );

    const output = (await provider.execute(
      CONTEXT,
      'finance_transaction_update',
      { transactionId: TRANSACTION_ID, categoryId: CATEGORY_ID },
    )) as Record<string, unknown>;

    expect(facade.updateTransaction).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
      { categoryId: CATEGORY_ID },
    );
    expect(output).toMatchObject({
      changed: ['categoryId'],
      previous: {
        categoryId: null,
        merchant: 'Súper',
        description: null,
        notes: null,
      },
    });
  });

  it('solo confirma un movimiento pendiente', async () => {
    const { provider, facade } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'finance_transaction_confirm', {
        transactionId: TRANSACTION_ID,
      }),
    ).rejects.toMatchObject({ code: 'TRANSACTION_NOT_PENDING' });
    expect(facade.confirmTransaction).not.toHaveBeenCalled();

    facade.getTransaction.mockResolvedValue(
      fakeTransaction({ status: 'PENDING' }),
    );
    await provider.execute(CONTEXT, 'finance_transaction_confirm', {
      transactionId: TRANSACTION_ID,
    });
    expect(facade.confirmTransaction).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );
  });

  it('transfiere entre dos cuentas propias con origen AI', async () => {
    const { provider, facade } = createProvider();
    facade.listAccounts.mockResolvedValue([
      {
        id: ACCOUNT_ID,
        name: 'Ahorro',
        currency: 'DOP',
        balance: '1000.00',
        isActive: true,
      },
      {
        id: OTHER_ACCOUNT_ID,
        name: 'Corriente',
        currency: 'DOP',
        balance: '0.00',
        isActive: true,
      },
    ] as never);

    const output = (await provider.execute(CONTEXT, 'finance_transfer_create', {
      fromAccountId: ACCOUNT_ID,
      toAccountId: OTHER_ACCOUNT_ID,
      amount: '1000',
      transactionDate: '2026-12-05',
    })) as Record<string, unknown>;

    expect(facade.createTransferTransaction).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        fromAccountId: ACCOUNT_ID,
        toAccountId: OTHER_ACCOUNT_ID,
        amount: 1000,
        source: 'AI',
      }),
    );
    expect(output).toMatchObject({
      transferGroupId: 'group-1',
      transactionId: 'tx-debit',
      fromAccountName: 'Ahorro',
    });
  });

  it('paga la tarjeta desde una cuenta propia con origen AI', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_card_payment_create',
      {
        fromAccountId: ACCOUNT_ID,
        cardId: CARD_ID,
        amount: '500',
        transactionDate: '2026-12-05',
      },
    )) as Record<string, unknown>;

    expect(facade.createCardPayment).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        fromAccountId: ACCOUNT_ID,
        cardId: CARD_ID,
        amount: 500,
        source: 'AI',
      }),
    );
    expect(output).toMatchObject({ cardName: 'Visa Oro' });
  });

  it('ajusta el saldo con el importe que debe quedar y guarda el anterior', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(CONTEXT, 'finance_balance_adjust', {
      accountId: ACCOUNT_ID,
      balance: '1200',
    })) as Record<string, unknown>;

    expect(facade.adjustBalance).toHaveBeenCalledWith('user-1', {
      accountId: ACCOUNT_ID,
      currency: 'DOP',
      balance: 1200,
    });
    expect(output).toMatchObject({
      previousBalance: '1000.00',
      balance: '1200.00',
      adjusted: true,
      transactionId: 'tx-adjustment',
    });
  });

  it('crea una categoría con el tipo del padre cuando no se indica', async () => {
    const { provider, facade } = createProvider();
    facade.listCategories.mockResolvedValue([
      {
        id: CATEGORY_ID,
        name: 'Casa',
        type: 'INCOME',
        parentId: null,
        isSystem: false,
      },
    ] as never);

    await provider.execute(CONTEXT, 'finance_category_create', {
      name: 'Mascotas',
      parentId: CATEGORY_ID,
    });

    expect(facade.createCategory).toHaveBeenCalledWith('user-1', {
      name: 'Mascotas',
      type: 'INCOME',
      parentId: CATEGORY_ID,
    });
  });

  it('crea el presupuesto del mes solo con una categoría de gasto', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(CONTEXT, 'finance_budget_create', {
      categoryId: CATEGORY_ID,
      amountLimit: '8000',
      month: '2026-12',
    })) as Record<string, unknown>;

    expect(facade.createBudget).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        categoryIds: [CATEGORY_ID],
        periodType: 'MONTHLY',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        amountLimit: 8000,
      }),
    );
    expect(output).toMatchObject({
      budgetId: 'budget-1',
      categoryName: 'Súper',
      amountLimit: '8000.00',
    });
  });

  it('rechaza un presupuesto sobre una categoría de ingreso', async () => {
    const { provider, facade } = createProvider();
    facade.listCategories.mockResolvedValue([
      {
        id: CATEGORY_ID,
        name: 'Sueldo',
        type: 'INCOME',
        parentId: null,
        isSystem: false,
      },
    ] as never);

    await expect(
      provider.execute(CONTEXT, 'finance_budget_create', {
        categoryId: CATEGORY_ID,
        amountLimit: '8000',
        month: '2026-12',
      }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_INVALID_ARGUMENTS' });
  });
});

describe('deshacer una escritura de Finanzas', () => {
  it('deshace el gasto con la reversión del dominio, sin borrar el original', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_transaction_create');

    const undone = await definition.undo!(
      CONTEXT,
      undoInput(
        { transactionId: TRANSACTION_ID },
        { transactionId: TRANSACTION_ID, amount: '450.00' },
      ),
    );

    expect(facade.reverseTransaction).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );
    expect(undone).toMatchObject({
      transactionId: TRANSACTION_ID,
      status: 'REVERSED',
    });
  });

  it('no deshace el gasto si el movimiento cambió o ya no está', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_transaction_create');
    const input = undoInput(
      { transactionId: TRANSACTION_ID },
      { transactionId: TRANSACTION_ID, amount: '450.00' },
    );

    await expect(definition.undoCheck!(CONTEXT, input)).resolves.toBeNull();

    facade.getTransaction.mockResolvedValue(fakeTransaction({ amount: '999' }));
    await expect(definition.undoCheck!(CONTEXT, input)).resolves.toBe(
      'UNDO_TARGET_CHANGED',
    );

    facade.getTransaction.mockRejectedValue(
      new NotFoundException('Transacción no encontrada'),
    );
    await expect(definition.undoCheck!(CONTEXT, input)).resolves.toBe(
      'UNDO_TARGET_MISSING',
    );
  });

  it('devuelve el movimiento a sus valores anteriores y respeta un cambio posterior', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockResolvedValue(
      fakeTransaction({ categoryId: 'category-2' }),
    );
    const definition = definitionOf(provider, 'finance_transaction_update');
    const input = undoInput(
      {
        transactionId: TRANSACTION_ID,
        changed: ['categoryId'],
        previous: {
          categoryId: null,
          merchant: 'Súper',
          description: null,
          notes: null,
        },
      },
      { transactionId: TRANSACTION_ID, categoryId: 'category-2' },
    );

    await expect(definition.undoCheck!(CONTEXT, input)).resolves.toBeNull();
    await definition.undo!(CONTEXT, input);
    expect(facade.updateTransaction).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
      { categoryId: null },
    );

    facade.getTransaction.mockResolvedValue(
      fakeTransaction({ categoryId: 'category-3' }),
    );
    await expect(definition.undoCheck!(CONTEXT, input)).resolves.toBe(
      'UNDO_TARGET_CHANGED',
    );
  });

  it('deshace la confirmación devolviendo el movimiento a pendiente', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_transaction_confirm');

    await definition.undo!(
      CONTEXT,
      undoInput({ transactionId: TRANSACTION_ID }, null),
    );

    expect(facade.unconfirmTransaction).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );
  });

  it('deshace la transferencia con la reversión de sus dos patas', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_transfer_create');
    const input = undoInput(
      { transactionId: 'tx-debit', transferGroupId: 'group-1' },
      { transferGroupId: 'group-1' },
    );

    await expect(definition.undoCheck!(CONTEXT, input)).resolves.toBeNull();
    const undone = await definition.undo!(CONTEXT, input);

    expect(facade.reverseTransfer).toHaveBeenCalledWith('user-1', 'tx-debit');
    expect(undone).toMatchObject({
      transferGroupId: 'group-1',
      status: 'REVERSED',
    });
  });

  it('deshace el pago de tarjeta con la reversión de sus dos patas', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_card_payment_create');

    await definition.undo!(
      CONTEXT,
      undoInput(
        { transactionId: 'tx-payment', transferGroupId: 'group-2' },
        { transferGroupId: 'group-2' },
      ),
    );

    expect(facade.reverseTransfer).toHaveBeenCalledWith('user-1', 'tx-payment');
  });

  it('devuelve el saldo anterior y no pisa un saldo que cambió', async () => {
    const { provider, facade } = createProvider();
    facade.listAccounts.mockResolvedValue([
      {
        id: ACCOUNT_ID,
        name: 'Ahorro',
        currency: 'DOP',
        balance: '1200.00',
        freeBalance: '1200.00',
        isActive: true,
      },
    ] as never);
    const definition = definitionOf(provider, 'finance_balance_adjust');
    const input = undoInput(
      { accountId: ACCOUNT_ID, currency: 'DOP', previousBalance: '1000.00' },
      { balance: '1200.00' },
    );

    await expect(definition.undoCheck!(CONTEXT, input)).resolves.toBeNull();
    await definition.undo!(CONTEXT, input);
    expect(facade.adjustBalance).toHaveBeenCalledWith('user-1', {
      accountId: ACCOUNT_ID,
      currency: 'DOP',
      balance: 1000,
      description: 'Deshacer ajuste de saldo',
    });

    facade.listAccounts.mockResolvedValue([
      {
        id: ACCOUNT_ID,
        name: 'Ahorro',
        currency: 'DOP',
        balance: '1300.00',
        freeBalance: '1300.00',
        isActive: true,
      },
    ] as never);
    await expect(definition.undoCheck!(CONTEXT, input)).resolves.toBe(
      'UNDO_TARGET_CHANGED',
    );
  });

  it('manda la categoría creada a la papelera', async () => {
    const { provider, facade } = createProvider();
    facade.listCategories.mockResolvedValue([
      {
        id: 'category-new',
        name: 'Mascotas',
        type: 'EXPENSE',
        parentId: null,
        isSystem: false,
      },
    ] as never);
    const definition = definitionOf(provider, 'finance_category_create');
    const input = undoInput(
      { categoryId: 'category-new', name: 'Mascotas' },
      { categoryId: 'category-new' },
    );

    await expect(definition.undoCheck!(CONTEXT, input)).resolves.toBeNull();
    await definition.undo!(CONTEXT, input);
    expect(facade.deleteCategory).toHaveBeenCalledWith(
      'user-1',
      'category-new',
    );
  });

  it('manda el presupuesto a la papelera y respeta un tope editado después', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_budget_create');
    const input = undoInput(
      { budgetId: 'budget-1' },
      { budgetId: 'budget-1', amountLimit: '8000.00' },
    );

    await expect(definition.undoCheck!(CONTEXT, input)).resolves.toBeNull();
    await definition.undo!(CONTEXT, input);
    expect(facade.deleteBudget).toHaveBeenCalledWith('user-1', 'budget-1');

    facade.getBudget.mockResolvedValue({
      id: 'budget-1',
      amountLimit: '9000.00',
      amountSpent: '0.00',
      periodStart: new Date('2026-12-01T00:00:00.000Z'),
      periodEnd: new Date('2026-12-31T00:00:00.000Z'),
      category: { name: 'Súper' },
    });
    await expect(definition.undoCheck!(CONTEXT, input)).resolves.toBe(
      'UNDO_TARGET_CHANGED',
    );
  });
});
