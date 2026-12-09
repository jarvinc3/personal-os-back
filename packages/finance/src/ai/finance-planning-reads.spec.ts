import { NotFoundException } from '@nestjs/common';
import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  ACCOUNT_ID,
  INSTALLMENT_ID,
  LOAN_ID,
  PAYMENT_ID,
  RECEIVABLE_ID,
  SAVINGS_GOAL_ID,
  UNKNOWN_ID,
  asFacade,
  createFakeFacade,
  fakeInstallment,
  fakeSavingsGoal,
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

describe('lecturas de planificación de Finanzas para el agente', () => {
  it('lista las metas con lo apartado, lo que falta y su cuenta', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_savings_goal_list',
      {},
    )) as { items: Record<string, unknown>[]; hasMore: boolean };

    expect(facade.listSavingsGoals).toHaveBeenCalledWith('user-1');
    expect(output.items).toEqual([
      {
        savingsGoalId: SAVINGS_GOAL_ID,
        name: 'Viaje a Japón',
        description: 'Pasajes y hotel',
        targetAmount: '5000.00',
        currentAmount: '1200.00',
        remainingAmount: '3800.00',
        currency: 'DOP',
        targetDate: '2027-06-30',
        accountId: ACCOUNT_ID,
        accountName: 'Ahorro',
        mode: 'EARMARK',
        spendReducesProgress: true,
        isCompleted: false,
      },
    ]);
    expect(output.hasMore).toBe(false);
  });

  it('acota la lista de metas y avisa cuando hay más', async () => {
    const { provider, facade } = createProvider();
    facade.listSavingsGoals.mockResolvedValue([
      fakeSavingsGoal(),
      fakeSavingsGoal({ id: UNKNOWN_ID }),
    ]);

    const output = (await provider.execute(
      CONTEXT,
      'finance_savings_goal_list',
      { limit: 1 },
    )) as { items: unknown[]; hasMore: boolean };

    expect(output.items).toHaveLength(1);
    expect(output.hasMore).toBe(true);
  });

  it('lista los préstamos con su saldo, su cuota y lo que falta', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_loan_list',
      {},
    )) as { items: Record<string, unknown>[] };

    expect(facade.listLoans).toHaveBeenCalledWith('user-1');
    expect(output.items[0]).toMatchObject({
      loanId: LOAN_ID,
      name: 'Carro',
      lenderName: 'Banco Uno',
      institutionName: 'Banco Uno',
      currency: 'DOP',
      originalAmount: '120000.00',
      currentBalance: '75000.00',
      installmentAmount: '8500.00',
      installmentFreq: 'MONTHLY',
      totalInstallments: 24,
      paidInstallments: 5,
      remainingInstallments: 19,
      interestRate: '0.1800',
      accountId: ACCOUNT_ID,
      accountName: 'Ahorro',
    });
  });

  it('devuelve el plan de cuotas de un préstamo, con importes como texto', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(CONTEXT, 'finance_loan_schedule', {
      loanId: LOAN_ID,
    })) as { installments: Record<string, unknown>[]; hasMore: boolean };

    expect(facade.getLoanSchedule).toHaveBeenCalledWith('user-1', LOAN_ID);
    expect(output.installments).toEqual([
      expect.objectContaining({
        installmentId: INSTALLMENT_ID,
        installmentNo: 6,
        dueDate: '2027-01-05',
        amount: '8500.00',
        principal: '7000.00',
        interest: '1500.00',
        paidAmount: '0.00',
        status: 'PENDING',
      }),
    ]);
    expect(output.hasMore).toBe(false);
  });

  it('acota el plan de cuotas al límite pedido', async () => {
    const { provider, facade } = createProvider();
    facade.getLoanSchedule.mockResolvedValue([
      fakeInstallment({ installmentNo: 6 }),
      fakeInstallment({ id: UNKNOWN_ID, installmentNo: 7 }),
    ]);

    const output = (await provider.execute(CONTEXT, 'finance_loan_schedule', {
      loanId: LOAN_ID,
      limit: 1,
    })) as { installments: unknown[]; hasMore: boolean };

    expect(output.installments).toHaveLength(1);
    expect(output.hasMore).toBe(true);
  });

  it('un préstamo ajeno responde como no encontrado antes de leer su plan', async () => {
    const { provider, facade } = createProvider();
    facade.getLoan.mockRejectedValue(new NotFoundException());

    await expect(
      provider.execute(CONTEXT, 'finance_loan_schedule', {
        loanId: UNKNOWN_ID,
      }),
    ).rejects.toMatchObject({ code: 'LOAN_NOT_FOUND' });
    expect(facade.getLoanSchedule).not.toHaveBeenCalled();
  });

  it('calcula la vista previa del prepago sin aplicar nada', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_loan_prepayment_preview',
      { loanId: LOAN_ID, amount: '5000', mode: 'REDUCE_TERM' },
    )) as Record<string, unknown>;

    expect(facade.previewLoanPrepayment).toHaveBeenCalledWith(
      'user-1',
      LOAN_ID,
      5000,
      'REDUCE_TERM',
    );
    expect(output).toEqual({
      loanId: LOAN_ID,
      currency: 'DOP',
      amount: '5000.00',
      mode: 'REDUCE_TERM',
      newBalance: '70000.00',
      totalInstallments: 10,
      installmentAmount: '8200.00',
      interestRemaining: '12000.00',
      newEndDate: '2027-10-05',
    });
    expect(facade.prepayLoan).not.toHaveBeenCalled();
  });

  it('lista los cobros con lo pendiente y su estado', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_receivable_list',
      {},
    )) as { items: Record<string, unknown>[] };

    expect(facade.listReceivables).toHaveBeenCalledWith('user-1');
    expect(output.items[0]).toMatchObject({
      receivableId: RECEIVABLE_ID,
      debtorName: 'Carlos',
      amount: '1500.00',
      paidAmount: '500.00',
      outstanding: '1000.00',
      currency: 'DOP',
      dueDate: '2027-01-15',
      status: 'PARTIAL',
    });
  });

  it('devuelve un cobro con sus últimos pagos', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(CONTEXT, 'finance_receivable_get', {
      receivableId: RECEIVABLE_ID,
    })) as { payments: Record<string, unknown>[] };

    expect(facade.listReceivablePayments).toHaveBeenCalledWith(
      'user-1',
      RECEIVABLE_ID,
      { limit: 20 },
    );
    expect(output).toMatchObject({
      receivableId: RECEIVABLE_ID,
      outstanding: '1000.00',
    });
    expect(output.payments).toEqual([
      expect.objectContaining({
        paymentId: PAYMENT_ID,
        amount: '500.00',
        appliedAmount: '500.00',
        excessAmount: '0.00',
      }),
    ]);
  });

  it('un cobro ajeno responde como no encontrado', async () => {
    const { provider, facade } = createProvider();
    facade.getReceivable.mockRejectedValue(new NotFoundException());

    await expect(
      provider.execute(CONTEXT, 'finance_receivable_get', {
        receivableId: UNKNOWN_ID,
      }),
    ).rejects.toMatchObject({ code: 'RECEIVABLE_NOT_FOUND' });
  });

  it('lee las metas, los préstamos y los cobros sin crear acciones pendientes', () => {
    const { provider } = createProvider();

    for (const capabilityId of [
      'finance_savings_goal_list',
      'finance_loan_list',
      'finance_loan_schedule',
      'finance_loan_prepayment_preview',
      'finance_receivable_list',
      'finance_receivable_get',
    ]) {
      const definition = provider
        .describe()
        .find((candidate) => candidate.id === capabilityId);
      expect({ capabilityId, effect: definition?.effect }).toEqual({
        capabilityId,
        effect: 'READ',
      });
      expect(definition?.reversibility).toBeUndefined();
      expect(definition?.confirmation).toBeUndefined();
    }
  });
});
