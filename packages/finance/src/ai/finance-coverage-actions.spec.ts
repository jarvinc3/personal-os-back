import { NotFoundException } from '@nestjs/common';
import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import { deletionPreview } from './finance-entity-deletions';
import {
  ACCOUNT_ID,
  ALLOCATION_ID,
  CARD_ID,
  CATEGORY_ID,
  LOAN_ID,
  MERCHANT_ID,
  OTHER_ACCOUNT_ID,
  OTHER_MERCHANT_ID,
  RECEIVABLE_ID,
  SAVINGS_GOAL_ID,
  TRANSACTION_ID,
  UNKNOWN_ID,
  asFacade,
  createFakeFacade,
  fakeAllocation,
  fakeReceivable,
  fakeSavingsGoal,
  fakeTransaction,
} from './finance-ai-spec-helpers';
import type { DeletionImpact } from '../shared/domain/deletion-impact';

const CONTEXT: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

const OTHER_RECEIVABLE_ID = 'abababab-abab-4bab-8bab-abababababab';
const BUDGET_ID = '0f5a1b0c-3c9c-4c58-b0e6-9c4b1e2a7d10';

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

function definitionOf(provider: FinanceAiCapabilities, capabilityId: string) {
  const definition = provider
    .describe()
    .find((candidate) => candidate.id === capabilityId);
  if (!definition) {
    throw new Error(`Finance no declara ${capabilityId}`);
  }
  return definition;
}

function previewOf(provider: FinanceAiCapabilities, capabilityId: string) {
  const preview = definitionOf(provider, capabilityId).preview;
  if (!preview) {
    throw new Error(`${capabilityId} no declara vista previa`);
  }
  return preview;
}

function undoOf(provider: FinanceAiCapabilities, capabilityId: string) {
  const definition = definitionOf(provider, capabilityId);
  if (!definition.undo || !definition.undoCheck) {
    throw new Error(`${capabilityId} no declara deshacer`);
  }
  return { undo: definition.undo, undoCheck: definition.undoCheck };
}

function cardWithBalance(balance = '500.00') {
  return {
    id: CARD_ID,
    name: 'Visa Oro',
    institutionName: 'Banco Uno',
    type: 'CREDIT',
    network: 'VISA',
    lastFour: '4242',
    isActive: true,
    balances: [
      {
        currency: 'DOP',
        balance,
        creditLimit: '5000.00',
        availableCredit: '4500.00',
      },
    ],
  };
}

function groupedPayment({
  status = 'PENDING',
  ...overrides
}: Record<string, unknown> = {}) {
  return fakeTransaction({
    status,
    transferGroupId: 'group-payment',
    transferToCardId: CARD_ID,
    transferToCardName: 'Visa Oro',
    transferToAmount: '450.00',
    transferToCurrency: 'DOP',
    ...overrides,
  });
}

function groupedTransfer({
  status = 'PENDING',
  ...overrides
}: Record<string, unknown> = {}) {
  return fakeTransaction({
    status,
    transferGroupId: 'group-transfer',
    transferToAccountId: OTHER_ACCOUNT_ID,
    transferToAccountName: 'Corriente',
    transferToAmount: '450.00',
    transferToCurrency: 'DOP',
    ...overrides,
  });
}

function twoAccounts() {
  return [
    {
      id: ACCOUNT_ID,
      name: 'Ahorro',
      institutionName: 'Banco Uno',
      type: 'SAVINGS',
      currency: 'DOP',
      balance: '1000.00',
      freeBalance: '1000.00',
      isActive: true,
    },
    {
      id: OTHER_ACCOUNT_ID,
      name: 'Corriente',
      institutionName: 'Banco Uno',
      type: 'CHECKING',
      currency: 'DOP',
      balance: '200.00',
      freeBalance: '200.00',
      isActive: true,
    },
  ];
}

describe('tanda 3 de cobertura del agente de Finanzas', () => {
  it('declara las dieciséis acciones nuevas con su confirmación y vista previa', () => {
    const { provider } = createProvider();
    const reversible = [
      'finance_card_payment_confirm',
      'finance_card_payment_unconfirm',
      'finance_card_payment_delete',
      'finance_transfer_confirm',
      'finance_transfer_unconfirm',
      'finance_transfer_delete',
      'finance_transaction_unconfirm',
      'finance_category_delete',
      'finance_budget_delete',
      'finance_merchant_delete',
      'finance_receivable_delete',
      'finance_savings_goal_delete',
    ];
    const irreversible = [
      'finance_transaction_not_duplicate',
      'finance_card_balance_delete',
      'finance_receivable_credit_apply',
      'finance_savings_goal_allocation_delete',
    ];

    for (const capabilityId of reversible) {
      const definition = definitionOf(provider, capabilityId);
      expect(definition).toMatchObject({
        effect: 'WRITE',
        reversibility: 'REVERSIBLE',
        confirmation: 'ALWAYS',
      });
      expect(typeof definition.preview).toBe('function');
      expect(typeof definition.undo).toBe('function');
      expect(typeof definition.undoCheck).toBe('function');
    }
    for (const capabilityId of irreversible) {
      const definition = definitionOf(provider, capabilityId);
      expect(definition).toMatchObject({
        effect: 'WRITE',
        reversibility: 'IRREVERSIBLE',
        confirmation: 'ALWAYS',
      });
      expect(typeof definition.preview).toBe('function');
      expect(definition.undo).toBeUndefined();
      expect(definition.undoCheck).toBeUndefined();
    }
  });

  it('confirma, devuelve a pendiente y borra un pago de tarjeta mostrando saldos', async () => {
    const { provider, facade } = createProvider();
    facade.listCards.mockResolvedValue([cardWithBalance()] as never);
    facade.getTransaction.mockResolvedValue(groupedPayment());

    const preview = await previewOf(provider, 'finance_card_payment_confirm')(
      CONTEXT,
      { transactionId: TRANSACTION_ID },
    );
    expect(preview.summary).toBe(
      'Se confirman los 2 movimientos del pago de tarjeta de Ahorro a Visa Oro: Ahorro DOP 1,000.00 → DOP 550.00 y Visa Oro DOP 500.00 → DOP 950.00',
    );
    expect(preview.total).toBe(2);
    expect(preview.warnings[0]).not.toContain('no se puede deshacer');
    expect(preview.examples).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: 'Ahorro' }),
        expect.objectContaining({ label: 'Visa Oro' }),
        expect.objectContaining({
          label: 'Ahorro (saldo)',
          detail: 'DOP 1,000.00 → DOP 550.00',
        }),
        expect.objectContaining({
          label: 'Visa Oro (saldo)',
          detail: 'DOP 500.00 → DOP 950.00',
        }),
      ]),
    );

    const confirmed = (await provider.execute(
      CONTEXT,
      'finance_card_payment_confirm',
      { transactionId: TRANSACTION_ID },
    )) as Record<string, unknown>;
    expect(facade.confirmTransfer).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );
    expect(confirmed).toEqual({
      transactionId: TRANSACTION_ID,
      transferGroupId: 'group-payment',
      status: 'CONFIRMED',
    });
    facade.getTransaction.mockResolvedValue(
      groupedPayment({ status: 'CONFIRMED' }),
    );
    const confirmUndo = undoOf(provider, 'finance_card_payment_confirm');
    await expect(
      confirmUndo.undoCheck(CONTEXT, {
        payload: { transactionId: TRANSACTION_ID },
        appliedResult: confirmed,
        executedAt: new Date(),
      }),
    ).resolves.toBeNull();
    await confirmUndo.undo(CONTEXT, {
      payload: { transactionId: TRANSACTION_ID },
      appliedResult: confirmed,
      executedAt: new Date(),
    });
    expect(facade.unconfirmTransfer).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );

    facade.getTransaction.mockResolvedValue(
      groupedPayment({ status: 'CONFIRMED' }),
    );
    const unconfirmPreview = await previewOf(
      provider,
      'finance_card_payment_unconfirm',
    )(CONTEXT, { transactionId: TRANSACTION_ID });
    expect(unconfirmPreview.summary).toContain(
      'Se devuelven a pendiente los 2 movimientos del pago de tarjeta',
    );
    expect(unconfirmPreview.examples).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: 'Ahorro (saldo)',
          detail: 'DOP 1,000.00 → DOP 1,450.00',
        }),
        expect.objectContaining({
          label: 'Visa Oro (saldo)',
          detail: 'DOP 500.00 → DOP 50.00',
        }),
      ]),
    );
    await provider.execute(CONTEXT, 'finance_card_payment_unconfirm', {
      transactionId: TRANSACTION_ID,
    });
    expect(facade.unconfirmTransfer).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );
    const unconfirmUndo = undoOf(provider, 'finance_card_payment_unconfirm');
    await unconfirmUndo.undo(CONTEXT, {
      payload: { transactionId: TRANSACTION_ID },
      appliedResult: { transferGroupId: 'group-payment' },
      executedAt: new Date(),
    });
    expect(facade.confirmTransfer).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );

    const deletePreview = await previewOf(
      provider,
      'finance_card_payment_delete',
    )(CONTEXT, { transactionId: TRANSACTION_ID });
    expect(deletePreview.summary).toBe(
      'Se borran los 2 movimientos del pago de tarjeta de Ahorro a Visa Oro: Ahorro DOP 1,000.00 → DOP 1,450.00 y Visa Oro DOP 500.00 → DOP 50.00',
    );
    expect(deletePreview.warnings[0]).toContain('papelera');
    const deleted = (await provider.execute(
      CONTEXT,
      'finance_card_payment_delete',
      { transactionId: TRANSACTION_ID },
    )) as Record<string, unknown>;
    expect(facade.deleteTransaction).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );
    expect(deleted).toEqual({
      transactionId: TRANSACTION_ID,
      transferGroupId: 'group-payment',
      deleted: true,
    });
    const deleteUndo = undoOf(provider, 'finance_card_payment_delete');
    facade.pendingDeletions.mockResolvedValueOnce(
      new Map([
        [
          'transaction:group-payment',
          {
            type: 'transaction',
            id: 'group-payment',
            deletedAt: '2026-12-08T12:00:00.000Z',
            sizeBytes: 1024,
          },
        ],
      ]),
    );
    await expect(
      deleteUndo.undoCheck(CONTEXT, {
        payload: { transactionId: TRANSACTION_ID },
        appliedResult: deleted,
        executedAt: new Date(),
      }),
    ).resolves.toBeNull();
    await deleteUndo.undo(CONTEXT, {
      payload: { transactionId: TRANSACTION_ID },
      appliedResult: deleted,
      executedAt: new Date(),
    });
    expect(facade.restoreEntity).toHaveBeenCalledWith('user-1', {
      kind: 'transaction',
      id: 'group-payment',
    });
  });

  it('confirma, devuelve a pendiente y borra una transferencia con sus dos cuentas', async () => {
    const { provider, facade } = createProvider();
    facade.listAccounts.mockResolvedValue(twoAccounts());
    facade.getTransaction.mockResolvedValue(groupedTransfer());

    const preview = await previewOf(provider, 'finance_transfer_confirm')(
      CONTEXT,
      { transactionId: TRANSACTION_ID },
    );
    expect(preview.summary).toBe(
      'Se confirman los 2 movimientos de la transferencia de Ahorro a Corriente: Ahorro DOP 1,000.00 → DOP 550.00 y Corriente DOP 200.00 → DOP 650.00',
    );
    expect(preview.examples).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: 'Corriente (saldo)',
          detail: 'DOP 200.00 → DOP 650.00',
        }),
      ]),
    );
    await provider.execute(CONTEXT, 'finance_transfer_confirm', {
      transactionId: TRANSACTION_ID,
    });
    expect(facade.confirmTransfer).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );

    facade.getTransaction.mockResolvedValue(
      groupedTransfer({ status: 'CONFIRMED' }),
    );
    const unconfirmPreview = await previewOf(
      provider,
      'finance_transfer_unconfirm',
    )(CONTEXT, { transactionId: TRANSACTION_ID });
    expect(unconfirmPreview.summary).toContain(
      'Se devuelven a pendiente los 2 movimientos de la transferencia',
    );
    await provider.execute(CONTEXT, 'finance_transfer_unconfirm', {
      transactionId: TRANSACTION_ID,
    });
    expect(facade.unconfirmTransfer).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );

    const deletePreview = await previewOf(provider, 'finance_transfer_delete')(
      CONTEXT,
      { transactionId: TRANSACTION_ID },
    );
    expect(deletePreview.summary).toContain(
      'Se borran los 2 movimientos de la transferencia de Ahorro a Corriente',
    );
    await provider.execute(CONTEXT, 'finance_transfer_delete', {
      transactionId: TRANSACTION_ID,
    });
    expect(facade.deleteTransaction).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );
  });

  it('rechaza un movimiento ajeno o que no es de una transferencia', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockRejectedValue(new NotFoundException());
    await expect(
      previewOf(provider, 'finance_transfer_confirm')(CONTEXT, {
        transactionId: UNKNOWN_ID,
      }),
    ).rejects.toMatchObject({ code: 'TRANSACTION_NOT_FOUND' });
    expect(facade.confirmTransfer).not.toHaveBeenCalled();

    facade.getTransaction.mockResolvedValue(fakeTransaction());
    await expect(
      provider.execute(CONTEXT, 'finance_transfer_delete', {
        transactionId: TRANSACTION_ID,
      }),
    ).rejects.toMatchObject({ code: 'TRANSFER_NOT_FOUND' });
    expect(facade.deleteTransaction).not.toHaveBeenCalled();
  });

  it('responde cambios y ausencias en los deshacer de estado y borrado', async () => {
    const { provider, facade } = createProvider();
    const confirmUndo = undoOf(provider, 'finance_transfer_confirm');
    facade.getTransaction.mockResolvedValueOnce(
      fakeTransaction({ status: 'PENDING', transferGroupId: 'group-1' }),
    );
    await expect(
      confirmUndo.undoCheck(CONTEXT, {
        payload: { transactionId: TRANSACTION_ID },
        appliedResult: null,
        executedAt: new Date(),
      }),
    ).resolves.toBe('UNDO_TARGET_CHANGED');
    facade.getTransaction.mockResolvedValueOnce(null);
    // El helper devuelve null cuando no existe; se simula el rechazo del not found.
    facade.getTransaction.mockRejectedValueOnce(new NotFoundException());
    await expect(
      confirmUndo.undoCheck(CONTEXT, {
        payload: { transactionId: TRANSACTION_ID },
        appliedResult: null,
        executedAt: new Date(),
      }),
    ).resolves.toBe('UNDO_TARGET_MISSING');

    const deleteUndo = undoOf(provider, 'finance_transfer_delete');
    facade.pendingDeletions.mockResolvedValueOnce(new Map());
    await expect(
      deleteUndo.undoCheck(CONTEXT, {
        payload: { transactionId: TRANSACTION_ID },
        appliedResult: { transferGroupId: 'group-1' },
        executedAt: new Date(),
      }),
    ).resolves.toBe('UNDO_TARGET_MISSING');
    await expect(
      deleteUndo.undo(CONTEXT, {
        payload: { transactionId: TRANSACTION_ID },
        appliedResult: null,
        executedAt: new Date(),
      }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_INVALID_ARGUMENTS' });
  });

  it('devuelve un movimiento a pendiente mostrando saldo y presupuesto', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockResolvedValue(
      fakeTransaction({
        status: 'CONFIRMED',
        amount: '450',
        amountBaseCurrency: '450',
      }),
    );
    facade.listBudgets.mockResolvedValue([
      {
        id: BUDGET_ID,
        name: 'Comida',
        categoryId: CATEGORY_ID,
        category: { name: 'Comida' },
        includeChildren: false,
        amountLimit: '8000.00',
        amountSpent: '7605.00',
        periodStart: new Date('2026-12-01T00:00:00.000Z'),
        periodEnd: new Date('2026-12-31T00:00:00.000Z'),
      },
    ] as never);

    const preview = await previewOf(provider, 'finance_transaction_unconfirm')(
      CONTEXT,
      { transactionId: TRANSACTION_ID },
    );
    expect(preview.summary).toContain(
      'Se devuelve Súper a pendiente: Ahorro DOP 1,000.00 → DOP 1,450.00 y el presupuesto Comida pasa de DOP 7,605.00 a DOP 7,155.00',
    );
    expect(preview.examples).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: 'Presupuesto Comida',
          detail: 'Gastado DOP 7,605.00 → DOP 7,155.00',
        }),
      ]),
    );
    const output = (await provider.execute(
      CONTEXT,
      'finance_transaction_unconfirm',
      { transactionId: TRANSACTION_ID },
    )) as Record<string, unknown>;
    expect(facade.unconfirmTransaction).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );
    expect(output).toMatchObject({
      transactionId: TRANSACTION_ID,
      status: 'PENDING',
    });

    const undo = undoOf(provider, 'finance_transaction_unconfirm');
    facade.getTransaction.mockResolvedValueOnce(
      fakeTransaction({ status: 'PENDING' }),
    );
    await expect(
      undo.undoCheck(CONTEXT, {
        payload: { transactionId: TRANSACTION_ID },
        appliedResult: null,
        executedAt: new Date(),
      }),
    ).resolves.toBeNull();
    await undo.undo(CONTEXT, {
      payload: { transactionId: TRANSACTION_ID },
      appliedResult: null,
      executedAt: new Date(),
    });
    expect(facade.confirmTransaction).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );
  });

  it('rechaza devolver a pendiente un movimiento de transferencia, ligado o inmutable', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockResolvedValueOnce(
      fakeTransaction({ transferGroupId: 'group-1' }),
    );
    await expect(
      previewOf(provider, 'finance_transaction_unconfirm')(CONTEXT, {
        transactionId: TRANSACTION_ID,
      }),
    ).rejects.toMatchObject({ code: 'TRANSACTION_LINKED' });

    facade.getTransaction.mockResolvedValueOnce(
      fakeTransaction({
        status: 'CONFIRMED',
        planningLink: {
          kind: 'LOAN_INSTALLMENT',
          targetId: LOAN_ID,
          label: 'x',
        },
      }),
    );
    await expect(
      provider.execute(CONTEXT, 'finance_transaction_unconfirm', {
        transactionId: TRANSACTION_ID,
      }),
    ).rejects.toMatchObject({ code: 'TRANSACTION_LINKED' });

    facade.getTransaction.mockResolvedValueOnce(
      fakeTransaction({ status: 'REVERSED' }),
    );
    await expect(
      provider.execute(CONTEXT, 'finance_transaction_unconfirm', {
        transactionId: TRANSACTION_ID,
      }),
    ).rejects.toMatchObject({ code: 'TRANSACTION_IMMUTABLE' });
    expect(facade.unconfirmTransaction).not.toHaveBeenCalled();
  });

  it('quita la marca de posible duplicado y avisa que es irreversible', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockResolvedValue(
      fakeTransaction({ possibleDuplicateOfId: OTHER_MERCHANT_ID }),
    );
    const preview = await previewOf(
      provider,
      'finance_transaction_not_duplicate',
    )(CONTEXT, { transactionId: TRANSACTION_ID });
    expect(preview.summary).toBe(
      'Se quita la marca de posible duplicado de Súper',
    );
    expect(preview.warnings[0]).toMatch(/^Esta acción no se puede deshacer/);
    const output = await provider.execute(
      CONTEXT,
      'finance_transaction_not_duplicate',
      { transactionId: TRANSACTION_ID },
    );
    expect(facade.markTransactionNotDuplicate).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );
    expect(output).toEqual({ transactionId: TRANSACTION_ID, success: true });

    facade.getTransaction.mockResolvedValue(fakeTransaction());
    const unmarked = await previewOf(
      provider,
      'finance_transaction_not_duplicate',
    )(CONTEXT, { transactionId: TRANSACTION_ID });
    expect(unmarked.summary).toContain('ya no está marcado');
  });

  it('borra una moneda guardada de la tarjeta con aviso irreversible', async () => {
    const { provider, facade } = createProvider();
    facade.listCards.mockResolvedValue([cardWithBalance()] as never);
    const preview = await previewOf(provider, 'finance_card_balance_delete')(
      CONTEXT,
      { cardId: CARD_ID, currency: 'dop' },
    );
    expect(preview.summary).toContain('Se borra el saldo en DOP de Visa Oro');
    expect(preview.warnings[0]).toMatch(/^Esta acción no se puede deshacer/);
    await provider.execute(CONTEXT, 'finance_card_balance_delete', {
      cardId: CARD_ID,
      currency: 'dop',
    });
    expect(facade.deleteCardBalance).toHaveBeenCalledWith(
      'user-1',
      CARD_ID,
      'DOP',
    );
  });

  it('rechaza una tarjeta ajena, de débito o una moneda sin saldo', async () => {
    const { provider, facade } = createProvider();
    facade.listCards.mockResolvedValueOnce([]);
    await expect(
      previewOf(provider, 'finance_card_balance_delete')(CONTEXT, {
        cardId: CARD_ID,
        currency: 'DOP',
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_OR_CARD_NOT_FOUND' });

    facade.listCards.mockResolvedValueOnce([
      { ...cardWithBalance(), type: 'DEBIT' },
    ] as never);
    await expect(
      previewOf(provider, 'finance_card_balance_delete')(CONTEXT, {
        cardId: CARD_ID,
        currency: 'DOP',
      }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_INVALID_ARGUMENTS' });

    facade.listCards.mockResolvedValueOnce([
      { ...cardWithBalance(), balances: [] },
    ] as never);
    await expect(
      previewOf(provider, 'finance_card_balance_delete')(CONTEXT, {
        cardId: CARD_ID,
        currency: 'DOP',
      }),
    ).rejects.toMatchObject({ code: 'CARD_BALANCE_NOT_FOUND' });
    expect(facade.deleteCardBalance).not.toHaveBeenCalled();
  });

  it('aplica el saldo a favor de un cobro a otro y muestra el avance de ambos', async () => {
    const { provider, facade } = createProvider();
    const source = fakeReceivable({
      id: RECEIVABLE_ID,
      creditBalance: '500.00',
      debtorName: 'Carlos',
    });
    const target = fakeReceivable({
      id: OTHER_RECEIVABLE_ID,
      debtorName: 'Ana',
      amount: '1500.00',
      paidAmount: '500.00',
      status: 'PARTIAL',
      creditBalance: '0.00',
    });
    facade.getReceivable.mockImplementation((_userId: string, id: string) =>
      Promise.resolve(id === RECEIVABLE_ID ? source : target),
    );
    const preview = await previewOf(
      provider,
      'finance_receivable_credit_apply',
    )(CONTEXT, {
      receivableId: RECEIVABLE_ID,
      targetReceivableId: OTHER_RECEIVABLE_ID,
      amount: '500',
    });
    expect(preview.summary).toBe(
      'Se aplica DOP 500.00 del saldo a favor de Carlos al cobro de Ana; Carlos queda con DOP 0.00 y Ana con DOP 500.00 pendiente',
    );
    expect(preview.examples).toEqual([
      {
        label: 'Carlos',
        detail: 'Saldo a favor DOP 500.00 → DOP 0.00',
      },
      {
        label: 'Ana',
        detail:
          'Cobrado DOP 500.00 → DOP 1,000.00; pendiente DOP 1,000.00 → DOP 500.00',
      },
    ]);
    expect(preview.warnings[0]).toMatch(/^Esta acción no se puede deshacer/);
    const output = await provider.execute(
      CONTEXT,
      'finance_receivable_credit_apply',
      {
        receivableId: RECEIVABLE_ID,
        targetReceivableId: OTHER_RECEIVABLE_ID,
        amount: '500',
        paidAt: '2026-12-15',
      },
    );
    expect(facade.applyReceivableCredit).toHaveBeenCalledWith(
      'user-1',
      RECEIVABLE_ID,
      {
        targetReceivableId: OTHER_RECEIVABLE_ID,
        amount: 500,
        paidAt: '2026-12-15',
      },
    );
    expect(output).toEqual({
      sourceReceivableId: RECEIVABLE_ID,
      targetReceivableId: OTHER_RECEIVABLE_ID,
      amount: '500.00',
      applied: true,
    });
  });

  it('usa todo el saldo a favor si no se indica importe y rechaza cobros cerrados', async () => {
    const { provider, facade } = createProvider();
    const source = fakeReceivable({
      id: RECEIVABLE_ID,
      creditBalance: '300.00',
      debtorName: 'Carlos',
    });
    const target = fakeReceivable({
      id: OTHER_RECEIVABLE_ID,
      debtorName: 'Ana',
      amount: '500.00',
      paidAmount: '200.00',
      status: 'PARTIAL',
      creditBalance: '0.00',
    });
    facade.getReceivable.mockImplementation((_userId: string, id: string) =>
      Promise.resolve(id === RECEIVABLE_ID ? source : target),
    );
    await provider.execute(CONTEXT, 'finance_receivable_credit_apply', {
      receivableId: RECEIVABLE_ID,
      targetReceivableId: OTHER_RECEIVABLE_ID,
    });
    expect(facade.applyReceivableCredit).toHaveBeenCalledWith(
      'user-1',
      RECEIVABLE_ID,
      { targetReceivableId: OTHER_RECEIVABLE_ID },
    );

    facade.getReceivable.mockImplementation((_userId: string, id: string) =>
      Promise.resolve(
        id === RECEIVABLE_ID ? { ...source, creditBalance: '0.00' } : target,
      ),
    );
    await expect(
      previewOf(provider, 'finance_receivable_credit_apply')(CONTEXT, {
        receivableId: RECEIVABLE_ID,
        targetReceivableId: OTHER_RECEIVABLE_ID,
      }),
    ).rejects.toMatchObject({ code: 'RECEIVABLE_NOT_OPEN' });

    facade.getReceivable.mockImplementation((_userId: string, id: string) =>
      Promise.resolve(
        id === RECEIVABLE_ID ? { ...source, creditBalance: '100.00' } : target,
      ),
    );
    await expect(
      previewOf(provider, 'finance_receivable_credit_apply')(CONTEXT, {
        receivableId: RECEIVABLE_ID,
        targetReceivableId: OTHER_RECEIVABLE_ID,
        amount: '500',
      }),
    ).rejects.toMatchObject({ code: 'RECEIVABLE_NOT_OPEN' });

    facade.getReceivable.mockImplementation((_userId: string, id: string) =>
      Promise.resolve(
        id === RECEIVABLE_ID ? source : { ...target, status: 'PAID' },
      ),
    );
    await expect(
      provider.execute(CONTEXT, 'finance_receivable_credit_apply', {
        receivableId: RECEIVABLE_ID,
        targetReceivableId: OTHER_RECEIVABLE_ID,
      }),
    ).rejects.toMatchObject({ code: 'RECEIVABLE_NOT_OPEN' });
  });

  it('elimina una asignación de meta y muestra cómo cambia su saldo', async () => {
    const { provider, facade } = createProvider();
    facade.getSavingsGoalContribution.mockResolvedValue(
      fakeAllocation({ id: ALLOCATION_ID }),
    );
    const preview = await previewOf(
      provider,
      'finance_savings_goal_allocation_delete',
    )(CONTEXT, {
      savingsGoalId: SAVINGS_GOAL_ID,
      allocationId: ALLOCATION_ID,
    });
    expect(preview.summary).toBe(
      'Se elimina la asignación de DOP 300.00 de Viaje a Japón: la meta pasa de DOP 1,200.00 a DOP 900.00',
    );
    expect(preview.warnings[0]).toMatch(/^Esta acción no se puede deshacer/);
    const output = await provider.execute(
      CONTEXT,
      'finance_savings_goal_allocation_delete',
      {
        savingsGoalId: SAVINGS_GOAL_ID,
        allocationId: ALLOCATION_ID,
      },
    );
    expect(facade.removeSavingsGoalContribution).toHaveBeenCalledWith(
      'user-1',
      SAVINGS_GOAL_ID,
      ALLOCATION_ID,
    );
    expect(output).toEqual({
      savingsGoalId: SAVINGS_GOAL_ID,
      allocationId: ALLOCATION_ID,
      removed: true,
    });
  });

  it('muestra el movimiento y el saldo al borrar una asignación con transferencia', async () => {
    const { provider, facade } = createProvider();
    facade.getSavingsGoalContribution.mockResolvedValue(
      fakeAllocation({
        id: ALLOCATION_ID,
        kind: 'WITHDRAWAL',
        amount: '300.00',
        transactionId: TRANSACTION_ID,
      }),
    );
    facade.getSavingsGoal.mockResolvedValue(
      fakeSavingsGoal({ spendReducesProgress: false }),
    );
    facade.getTransaction.mockResolvedValue(
      fakeTransaction({ status: 'CONFIRMED', amount: '300' }),
    );
    const preview = await previewOf(
      provider,
      'finance_savings_goal_allocation_delete',
    )(CONTEXT, {
      savingsGoalId: SAVINGS_GOAL_ID,
      allocationId: ALLOCATION_ID,
    });
    expect(preview.summary).toContain(
      'la meta pasa de DOP 1,200.00 a DOP 1,200.00',
    );
    expect(preview.summary).toContain('se borra su movimiento asociado');
    expect(preview.examples).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: 'Súper' }),
        expect.objectContaining({
          label: 'Ahorro (saldo)',
          detail: 'DOP 1,000.00 → DOP 1,300.00',
        }),
      ]),
    );

    facade.getSavingsGoal.mockResolvedValue(
      fakeSavingsGoal({ spendReducesProgress: true }),
    );
    const withdrawal = await previewOf(
      provider,
      'finance_savings_goal_allocation_delete',
    )(CONTEXT, {
      savingsGoalId: SAVINGS_GOAL_ID,
      allocationId: ALLOCATION_ID,
    });
    expect(withdrawal.summary).toContain(
      'la meta pasa de DOP 1,200.00 a DOP 1,500.00',
    );

    facade.getSavingsGoalContribution.mockResolvedValueOnce(
      fakeAllocation({
        id: ALLOCATION_ID,
        kind: 'CONTRIBUTION',
        transactionId: null,
        transferGroupId: 'group-1',
      }),
    );
    facade.listTransactions.mockResolvedValue({
      items: [fakeTransaction({ status: 'PENDING' })],
      nextCursor: null,
      hasMore: false,
    });
    const grouped = await previewOf(
      provider,
      'finance_savings_goal_allocation_delete',
    )(CONTEXT, {
      savingsGoalId: SAVINGS_GOAL_ID,
      allocationId: ALLOCATION_ID,
    });
    expect(grouped.summary).toContain('se borra su movimiento asociado');
  });

  it('rechaza una asignación o meta ajena como no encontrada', async () => {
    const { provider, facade } = createProvider();
    facade.getSavingsGoal.mockRejectedValueOnce(new NotFoundException());
    await expect(
      previewOf(provider, 'finance_savings_goal_allocation_delete')(CONTEXT, {
        savingsGoalId: UNKNOWN_ID,
        allocationId: ALLOCATION_ID,
      }),
    ).rejects.toMatchObject({ code: 'SAVINGS_GOAL_NOT_FOUND' });

    facade.getSavingsGoalContribution.mockRejectedValueOnce(
      new NotFoundException(),
    );
    await expect(
      previewOf(provider, 'finance_savings_goal_allocation_delete')(CONTEXT, {
        savingsGoalId: SAVINGS_GOAL_ID,
        allocationId: UNKNOWN_ID,
      }),
    ).rejects.toMatchObject({ code: 'SAVINGS_GOAL_ALLOCATION_NOT_FOUND' });
  });

  it('borra las cinco entidades nuevas con su vista previa y deshacer', async () => {
    const { provider, facade } = createProvider();
    const cases = [
      {
        id: 'finance_category_delete',
        args: { categoryId: CATEGORY_ID },
        kind: 'category',
        field: 'categoryId',
        name: 'Comida',
        counts: { categories: 1, budgets: 1, budgetAlerts: 1, transactions: 2 },
        code: 'CATEGORY_NOT_FOUND',
      },
      {
        id: 'finance_budget_delete',
        args: { budgetId: BUDGET_ID },
        kind: 'budget',
        field: 'budgetId',
        name: 'Comida',
        counts: { categories: 1, budgetAlerts: 1 },
        code: 'BUDGET_NOT_FOUND',
      },
      {
        id: 'finance_merchant_delete',
        args: { merchantId: MERCHANT_ID },
        kind: 'merchant',
        field: 'merchantId',
        name: 'Súper Nacional',
        counts: {
          aliases: 1,
          transactions: 2,
          patterns: 1,
          dismissals: 1,
        },
        code: 'MERCHANT_NOT_FOUND',
      },
      {
        id: 'finance_receivable_delete',
        args: { receivableId: RECEIVABLE_ID },
        kind: 'receivable',
        field: 'receivableId',
        name: 'Carlos',
        counts: { payments: 2 },
        code: 'RECEIVABLE_NOT_FOUND',
      },
      {
        id: 'finance_savings_goal_delete',
        args: { savingsGoalId: SAVINGS_GOAL_ID },
        kind: 'savingsGoal',
        field: 'savingsGoalId',
        name: 'Viaje a Japón',
        counts: { contributions: 2 },
        code: 'SAVINGS_GOAL_NOT_FOUND',
      },
    ] as const;

    for (const entry of cases) {
      facade.describeDeletion.mockResolvedValueOnce({
        kind: entry.kind,
        id: Object.values(entry.args)[0],
        name: entry.name,
        counts: {
          accounts: 0,
          cards: 0,
          loans: 0,
          transactions: 0,
          installments: 0,
          ...entry.counts,
        },
        samples: [],
      });
      const preview = await previewOf(provider, entry.id)(CONTEXT, entry.args);
      expect(preview.summary).toContain(`Se borra ${entry.name}`);
      expect(preview.warnings[0]).toContain('papelera');
      expect(preview.total).toBeGreaterThan(1);

      await provider.execute(CONTEXT, entry.id, entry.args);
      expect(facade.deleteEntity).toHaveBeenCalledWith('user-1', {
        kind: entry.kind,
        id: Object.values(entry.args)[0],
      });

      const undo = undoOf(provider, entry.id);
      const id = Object.values(entry.args)[0] as string;
      facade.pendingDeletions.mockResolvedValueOnce(
        new Map([[`${entry.kind}:${id}`, {} as never]]),
      );
      await expect(
        undo.undoCheck(CONTEXT, {
          payload: entry.args,
          appliedResult: null,
          executedAt: new Date(),
        }),
      ).resolves.toBeNull();
      await undo.undo(CONTEXT, {
        payload: entry.args,
        appliedResult: null,
        executedAt: new Date(),
      });
      expect(facade.restoreEntity).toHaveBeenCalledWith('user-1', {
        kind: entry.kind,
        id,
      });

      facade.describeDeletion.mockResolvedValueOnce(null);
      await expect(
        previewOf(provider, entry.id)(CONTEXT, entry.args),
      ).rejects.toMatchObject({ code: entry.code });
    }
  });

  it('resume todos los dependientes de un borrado', () => {
    const impact: DeletionImpact = {
      kind: 'merchant',
      id: MERCHANT_ID,
      name: 'Súper Nacional',
      counts: {
        accounts: 1,
        cards: 2,
        loans: 1,
        transactions: 3,
        installments: 4,
        categories: 2,
        budgets: 1,
        budgetAlerts: 2,
        payments: 3,
        contributions: 2,
        aliases: 1,
        patterns: 2,
        dismissals: 1,
      },
      samples: [],
    };
    const preview = deletionPreview(impact);
    expect(preview.summary).toContain('1 cuenta, 2 tarjetas, 1 préstamo');
    expect(preview.summary).toContain('2 categorías');
    expect(preview.summary).toContain('1 presupuesto');
    expect(preview.summary).toContain('3 pagos');
    expect(preview.summary).toContain('1 alias');
    expect(preview.summary).toContain('1 par descartado');
    expect(preview.total).toBe(26);
  });

  it('rechaza un id ajeno o inexistente en las acciones nuevas de un solo movimiento', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockRejectedValue(new NotFoundException());
    for (const [capabilityId, args] of [
      ['finance_transaction_unconfirm', { transactionId: UNKNOWN_ID }],
      ['finance_transaction_not_duplicate', { transactionId: UNKNOWN_ID }],
      ['finance_card_payment_confirm', { transactionId: UNKNOWN_ID }],
      ['finance_transfer_delete', { transactionId: UNKNOWN_ID }],
    ] as const) {
      await expect(
        provider.execute(CONTEXT, capabilityId, args),
      ).rejects.toMatchObject({ code: 'TRANSACTION_NOT_FOUND' });
    }
    expect(facade.unconfirmTransaction).not.toHaveBeenCalled();
    expect(facade.markTransactionNotDuplicate).not.toHaveBeenCalled();
    expect(facade.deleteTransaction).not.toHaveBeenCalled();
  });

  it('no borra un movimiento ligado al unir o al quitar la marca', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockResolvedValue(
      fakeTransaction({
        planningLink: {
          kind: 'SAVINGS_CONTRIBUTION',
          targetId: SAVINGS_GOAL_ID,
          label: 'Meta: Viaje',
        },
      }),
    );
    await expect(
      provider.execute(CONTEXT, 'finance_transaction_unconfirm', {
        transactionId: TRANSACTION_ID,
      }),
    ).rejects.toMatchObject({ code: 'TRANSACTION_LINKED' });
    expect(facade.deleteTransaction).not.toHaveBeenCalled();
  });
});
