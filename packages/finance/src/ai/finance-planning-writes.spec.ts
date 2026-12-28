import { ConflictException, NotFoundException } from '@nestjs/common';
import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  ACCOUNT_ID,
  ALLOCATION_ID,
  INSTALLMENT_ID,
  LOAN_ID,
  OTHER_ACCOUNT_ID,
  RECEIVABLE_ID,
  SAVINGS_GOAL_ID,
  TRANSACTION_ID,
  asFacade,
  createFakeFacade,
  fakeReceivable,
  fakeSavingsGoal,
  fakeTransaction,
} from './finance-ai-spec-helpers';

const CONTEXT: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

const KNOWN_PREVIEW = {
  expectedNewBalance: '70000.00',
  expectedTotalInstallments: 10,
  expectedInstallmentAmount: '8200.00',
  expectedInterestRemaining: '12000.00',
  expectedNewEndDate: '2027-10-05',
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

function definitionOf(provider: FinanceAiCapabilities, capabilityId: string) {
  const definition = provider
    .describe()
    .find((candidate) => candidate.id === capabilityId);
  if (!definition) {
    throw new Error(`Finance no declara ${capabilityId}`);
  }
  return definition;
}

function undoOf(provider: FinanceAiCapabilities, capabilityId: string) {
  const definition = definitionOf(provider, capabilityId);
  if (!definition.undo || !definition.undoCheck) {
    throw new Error(`${capabilityId} no declara deshacer`);
  }
  return { undo: definition.undo, undoCheck: definition.undoCheck };
}

describe('escrituras de planificación de Finanzas para el agente', () => {
  it('declara las cuatro escrituras reversibles con su deshacer', () => {
    const { provider } = createProvider();

    for (const capabilityId of [
      'finance_savings_goal_create',
      'finance_savings_goal_update',
      'finance_savings_goal_allocate',
      'finance_transaction_link',
    ]) {
      const definition = definitionOf(provider, capabilityId);
      expect(definition).toMatchObject({
        id: capabilityId,
        effect: 'WRITE',
        reversibility: 'REVERSIBLE',
        confirmation: 'USER_PREFERENCE',
      });
      expect(typeof definition.undo).toBe('function');
      expect(typeof definition.undoCheck).toBe('function');
    }
  });

  it('crea la meta con la moneda de la cuenta y la manda a la papelera al deshacer', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_savings_goal_create',
      {
        name: 'Viaje a Japón',
        targetAmount: '5000',
        accountId: ACCOUNT_ID,
        description: 'Pasajes y hotel',
        targetDate: '2027-06-30',
      },
    )) as Record<string, unknown>;

    expect(facade.createSavingsGoal).toHaveBeenCalledWith('user-1', {
      name: 'Viaje a Japón',
      targetAmount: 5000,
      accountId: ACCOUNT_ID,
      description: 'Pasajes y hotel',
      currency: 'DOP',
      targetDate: '2027-06-30',
    });
    expect(output).toMatchObject({
      savingsGoalId: SAVINGS_GOAL_ID,
      currentAmount: '1200.00',
    });

    const { undo, undoCheck } = undoOf(provider, 'finance_savings_goal_create');
    const input = {
      payload: { name: 'Viaje a Japón', targetAmount: '5000' },
      appliedResult: output,
      executedAt: new Date(),
    };
    await expect(undoCheck(CONTEXT, input)).resolves.toBeNull();
    await expect(undo(CONTEXT, input)).resolves.toEqual({
      savingsGoalId: SAVINGS_GOAL_ID,
      deleted: true,
    });
    expect(facade.deleteSavingsGoal).toHaveBeenCalledWith(
      'user-1',
      SAVINGS_GOAL_ID,
    );
  });

  it('reenvía el saldo inicial al crear la meta', async () => {
    const { provider, facade } = createProvider();

    await provider.execute(CONTEXT, 'finance_savings_goal_create', {
      name: 'Viaje a Japón',
      targetAmount: '5000',
      accountId: ACCOUNT_ID,
      currentAmount: '1500.00',
    });

    expect(facade.createSavingsGoal).toHaveBeenCalledWith('user-1', {
      name: 'Viaje a Japón',
      targetAmount: 5000,
      accountId: ACCOUNT_ID,
      currency: 'DOP',
      currentAmount: 1500,
    });
  });

  it('propaga el rechazo del saldo libre al crear la meta', async () => {
    const { provider, facade } = createProvider();
    facade.createSavingsGoal.mockRejectedValueOnce(
      new ConflictException({
        code: 'EARMARK_EXCEEDS_BALANCE',
        message: 'No tienes suficiente saldo libre en la cuenta.',
      }),
    );

    await expect(
      provider.execute(CONTEXT, 'finance_savings_goal_create', {
        name: 'Viaje a Japón',
        targetAmount: '5000',
        accountId: ACCOUNT_ID,
        currentAmount: '1500.00',
      }),
    ).rejects.toMatchObject({
      response: { code: 'EARMARK_EXCEEDS_BALANCE' },
    });
  });

  it('no deshace la creación si alguien apartó dinero después', async () => {
    const { provider, facade } = createProvider();
    facade.getSavingsGoal.mockResolvedValueOnce(
      fakeSavingsGoal({ currentAmount: '2000.00' }),
    );

    const { undoCheck } = undoOf(provider, 'finance_savings_goal_create');
    await expect(
      undoCheck(CONTEXT, {
        payload: { currentAmount: '1200.00' },
        appliedResult: {
          savingsGoalId: SAVINGS_GOAL_ID,
          currentAmount: '1200.00',
        },
        executedAt: new Date(),
      }),
    ).resolves.toBe('UNDO_TARGET_CHANGED');
  });

  it('edita la meta y devuelve los valores anteriores al deshacer', async () => {
    const { provider, facade } = createProvider();
    const updated = fakeSavingsGoal({
      name: 'Japón',
      targetAmount: '6000.00',
      targetDate: null,
    });
    facade.getSavingsGoal
      .mockResolvedValueOnce(fakeSavingsGoal())
      .mockResolvedValue(updated);
    facade.updateSavingsGoal.mockResolvedValueOnce(updated);

    const output = (await provider.execute(
      CONTEXT,
      'finance_savings_goal_update',
      {
        savingsGoalId: SAVINGS_GOAL_ID,
        name: 'Japón',
        targetAmount: '6000',
        targetDate: null,
      },
    )) as Record<string, unknown>;

    expect(facade.updateSavingsGoal).toHaveBeenCalledWith(
      'user-1',
      SAVINGS_GOAL_ID,
      { name: 'Japón', targetAmount: 6000, targetDate: null },
    );
    expect(output).toMatchObject({
      savingsGoalId: SAVINGS_GOAL_ID,
      name: 'Japón',
      targetAmount: '6000.00',
      changed: ['name', 'targetAmount', 'targetDate'],
      previous: {
        name: 'Viaje a Japón',
        targetAmount: '5000.00',
        targetDate: '2027-06-30',
      },
    });

    const { undo, undoCheck } = undoOf(provider, 'finance_savings_goal_update');
    const input = {
      payload: { savingsGoalId: SAVINGS_GOAL_ID },
      appliedResult: output,
      executedAt: new Date(),
    };
    await expect(undoCheck(CONTEXT, input)).resolves.toBeNull();
    await undo(CONTEXT, input);
    expect(facade.updateSavingsGoal).toHaveBeenLastCalledWith(
      'user-1',
      SAVINGS_GOAL_ID,
      {
        name: 'Viaje a Japón',
        targetAmount: 5000,
        targetDate: '2027-06-30',
      },
    );
  });

  it('reenvía la cuenta nueva al editar la meta y propaga el saldo libre insuficiente', async () => {
    const { provider, facade } = createProvider();
    facade.updateSavingsGoal.mockRejectedValueOnce(
      new ConflictException({
        code: 'EARMARK_EXCEEDS_BALANCE',
        message: 'No tienes suficiente saldo libre en la cuenta.',
      }),
    );

    await expect(
      provider.execute(CONTEXT, 'finance_savings_goal_update', {
        savingsGoalId: SAVINGS_GOAL_ID,
        accountId: OTHER_ACCOUNT_ID,
      }),
    ).rejects.toMatchObject({
      response: { code: 'EARMARK_EXCEEDS_BALANCE' },
    });
    expect(facade.updateSavingsGoal).toHaveBeenCalledWith(
      'user-1',
      SAVINGS_GOAL_ID,
      { accountId: OTHER_ACCOUNT_ID },
    );
  });

  it('no deshace la edición si alguien cambió la meta después', async () => {
    const { provider, facade } = createProvider();
    facade.getSavingsGoal.mockResolvedValue(
      fakeSavingsGoal({ name: 'Otro nombre' }),
    );

    const { undoCheck } = undoOf(provider, 'finance_savings_goal_update');
    await expect(
      undoCheck(CONTEXT, {
        payload: { savingsGoalId: SAVINGS_GOAL_ID },
        appliedResult: {
          savingsGoalId: SAVINGS_GOAL_ID,
          name: 'Japón',
          changed: ['name'],
        },
        executedAt: new Date(),
      }),
    ).resolves.toBe('UNDO_TARGET_CHANGED');
  });

  it('aparta dinero en una meta y elimina la asignación al deshacer', async () => {
    const { provider, facade } = createProvider();
    facade.getSavingsGoal
      .mockResolvedValueOnce(fakeSavingsGoal())
      .mockResolvedValueOnce(fakeSavingsGoal({ currentAmount: '1500.00' }));

    const output = (await provider.execute(
      CONTEXT,
      'finance_savings_goal_allocate',
      {
        savingsGoalId: SAVINGS_GOAL_ID,
        amount: '300',
        date: '2026-12-09',
      },
    )) as Record<string, unknown>;

    expect(facade.recordSavingsGoalContribution).toHaveBeenCalledWith(
      'user-1',
      SAVINGS_GOAL_ID,
      { kind: 'CONTRIBUTION', amount: 300, date: '2026-12-09' },
    );
    expect(output).toMatchObject({
      allocationId: ALLOCATION_ID,
      amount: '300.00',
      goalCurrentAmount: '1500.00',
    });

    const { undo, undoCheck } = undoOf(
      provider,
      'finance_savings_goal_allocate',
    );
    const input = {
      payload: { savingsGoalId: SAVINGS_GOAL_ID, amount: '300' },
      appliedResult: output,
      executedAt: new Date(),
    };
    await expect(undoCheck(CONTEXT, input)).resolves.toBeNull();
    await undo(CONTEXT, input);
    expect(facade.removeSavingsGoalContribution).toHaveBeenCalledWith(
      'user-1',
      SAVINGS_GOAL_ID,
      ALLOCATION_ID,
    );
  });

  it('rechaza un retiro mayor que lo apartado sin tocar la meta', async () => {
    const { provider, facade } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'finance_savings_goal_allocate', {
        savingsGoalId: SAVINGS_GOAL_ID,
        kind: 'WITHDRAWAL',
        amount: '5000',
        toAccountId: ACCOUNT_ID,
      }),
    ).rejects.toMatchObject({
      code: 'SAVINGS_GOAL_WITHDRAWAL_EXCEEDS_AVAILABLE',
    });
    expect(facade.recordSavingsGoalContribution).not.toHaveBeenCalled();
  });

  it('no deshace una asignación que ya no existe', async () => {
    const { provider, facade } = createProvider();
    facade.getSavingsGoalContribution.mockRejectedValue(
      new NotFoundException(),
    );

    const { undoCheck } = undoOf(provider, 'finance_savings_goal_allocate');
    await expect(
      undoCheck(CONTEXT, {
        payload: { savingsGoalId: SAVINGS_GOAL_ID },
        appliedResult: { allocationId: ALLOCATION_ID },
        executedAt: new Date(),
      }),
    ).resolves.toBe('UNDO_TARGET_MISSING');
  });

  it('une un movimiento con una cuota y lo desune al deshacer', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_transaction_link',
      {
        transactionId: TRANSACTION_ID,
        kind: 'LOAN_INSTALLMENT',
        loanId: LOAN_ID,
        installmentId: INSTALLMENT_ID,
      },
    )) as Record<string, unknown>;

    expect(facade.linkTransaction).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
      {
        kind: 'LOAN_INSTALLMENT',
        loanId: LOAN_ID,
        installmentId: INSTALLMENT_ID,
      },
    );
    expect(output).toEqual({
      transactionId: TRANSACTION_ID,
      kind: 'LOAN_INSTALLMENT',
      targetId: INSTALLMENT_ID,
      linkRowId: null,
      label: 'Cuota 6: Banco Uno',
    });

    facade.getTransaction.mockResolvedValue(
      fakeTransaction({
        planningLink: {
          kind: 'LOAN_INSTALLMENT',
          targetId: INSTALLMENT_ID,
          label: 'Cuota 6: Banco Uno',
        },
      }),
    );
    const { undo, undoCheck } = undoOf(provider, 'finance_transaction_link');
    const input = {
      payload: {
        transactionId: TRANSACTION_ID,
        kind: 'LOAN_INSTALLMENT',
        loanId: LOAN_ID,
        installmentId: INSTALLMENT_ID,
      },
      appliedResult: output,
      executedAt: new Date(),
    };
    await expect(undoCheck(CONTEXT, input)).resolves.toBeNull();
    await undo(CONTEXT, input);
    expect(facade.unlinkTransaction).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );
  });

  it('no une un movimiento que ya tiene un vínculo', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockResolvedValue(
      fakeTransaction({
        planningLink: {
          kind: 'RECEIVABLE_PAYMENT',
          targetId: RECEIVABLE_ID,
          label: 'Cobro: Carlos',
        },
      }),
    );

    await expect(
      provider.execute(CONTEXT, 'finance_transaction_link', {
        transactionId: TRANSACTION_ID,
        kind: 'SAVINGS_CONTRIBUTION',
        goalId: SAVINGS_GOAL_ID,
      }),
    ).rejects.toMatchObject({ code: 'TRANSACTION_LINKED' });
    expect(facade.linkTransaction).not.toHaveBeenCalled();
  });

  it('exige el destino que corresponde al tipo de vínculo', async () => {
    const { provider } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'finance_transaction_link', {
        transactionId: TRANSACTION_ID,
        kind: 'LOAN_INSTALLMENT',
        loanId: LOAN_ID,
      }),
    ).rejects.toThrow();
  });

  it('declara las tres escrituras irreversibles con confirmación obligatoria', () => {
    const { provider } = createProvider();

    for (const capabilityId of [
      'finance_loan_pay_installment',
      'finance_loan_prepay',
      'finance_receivable_payment_record',
    ]) {
      const definition = definitionOf(provider, capabilityId);
      expect(definition).toMatchObject({
        id: capabilityId,
        effect: 'WRITE',
        reversibility: 'IRREVERSIBLE',
        confirmation: 'ALWAYS',
      });
      expect(definition.undo).toBeUndefined();
      expect(definition.undoCheck).toBeUndefined();
    }
  });

  it('paga la próxima cuota con el desglose en texto', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_loan_pay_installment',
      { loanId: LOAN_ID, amount: '8500' },
    )) as Record<string, unknown>;

    expect(facade.payNextLoanInstallment).toHaveBeenCalledWith(
      'user-1',
      LOAN_ID,
      { amount: 8500 },
    );
    expect(output).toEqual({
      loanId: LOAN_ID,
      installmentNo: 6,
      status: 'PAID',
      paidAmount: '8500.00',
      currentBalance: '66500.00',
      breakdown: {
        lateFee: '0.00',
        fees: '0.00',
        insurance: '0.00',
        interest: '1500.00',
        principal: '7000.00',
        applied: '8500.00',
      },
    });
  });

  it('prepaga solo si el préstamo sigue como lo mostró la vista previa', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(CONTEXT, 'finance_loan_prepay', {
      loanId: LOAN_ID,
      amount: '5000',
      accountId: ACCOUNT_ID,
      mode: 'REDUCE_TERM',
      ...KNOWN_PREVIEW,
    })) as Record<string, unknown>;

    expect(facade.prepayLoan).toHaveBeenCalledWith('user-1', LOAN_ID, {
      amount: 5000,
      accountId: ACCOUNT_ID,
      mode: 'REDUCE_TERM',
    });
    expect(output).toMatchObject({
      loanId: LOAN_ID,
      prepaymentId: 'prepayment-1',
      amount: '5000.00',
      currentBalance: '70000.00',
      newEndDate: '2027-10-05',
    });
  });

  it('rechaza el prepago si el préstamo cambió desde la vista previa', async () => {
    const { provider, facade } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'finance_loan_prepay', {
        loanId: LOAN_ID,
        amount: '5000',
        accountId: ACCOUNT_ID,
        mode: 'REDUCE_TERM',
        ...KNOWN_PREVIEW,
        expectedNewBalance: '65000.00',
      }),
    ).rejects.toMatchObject({ code: 'LOAN_PREPAYMENT_CHANGED' });
    expect(facade.prepayLoan).not.toHaveBeenCalled();
  });

  it('registra el pago de un cobro y deja lo pendiente', async () => {
    const { provider, facade } = createProvider();
    facade.getReceivable
      .mockResolvedValueOnce(fakeReceivable())
      .mockResolvedValueOnce(fakeReceivable({ paidAmount: '1000.00' }));

    const output = (await provider.execute(
      CONTEXT,
      'finance_receivable_payment_record',
      {
        receivableId: RECEIVABLE_ID,
        amount: '500',
        accountId: ACCOUNT_ID,
        paidAt: '2026-12-09',
      },
    )) as Record<string, unknown>;

    expect(facade.recordReceivablePayment).toHaveBeenCalledWith(
      'user-1',
      RECEIVABLE_ID,
      {
        amount: 500,
        accountId: ACCOUNT_ID,
        paidAt: expect.stringMatching(/^2026-12-09T/),
      },
    );
    expect(output).toMatchObject({
      paymentId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      amount: '500.00',
      outstanding: '500.00',
    });
  });

  it('pide decidir qué hacer si el pago supera lo pendiente', async () => {
    const { provider, facade } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'finance_receivable_payment_record', {
        receivableId: RECEIVABLE_ID,
        amount: '2000',
        accountId: ACCOUNT_ID,
      }),
    ).rejects.toMatchObject({ code: 'RECEIVABLE_EXCESS_UNRESOLVED' });
    expect(facade.recordReceivablePayment).not.toHaveBeenCalled();
  });

  it('acepta el excedente como ingreso extra cuando el usuario lo eligió', async () => {
    const { provider, facade } = createProvider();
    facade.getReceivable.mockResolvedValue(
      fakeReceivable({ paidAmount: '1500.00' }),
    );

    await provider.execute(CONTEXT, 'finance_receivable_payment_record', {
      receivableId: RECEIVABLE_ID,
      amount: '2000',
      accountId: ACCOUNT_ID,
      excessHandling: 'EXTRA_INCOME',
    });

    expect(facade.recordReceivablePayment).toHaveBeenCalledWith(
      'user-1',
      RECEIVABLE_ID,
      expect.objectContaining({ amount: 2000, excessHandling: 'EXTRA_INCOME' }),
    );
  });
});
