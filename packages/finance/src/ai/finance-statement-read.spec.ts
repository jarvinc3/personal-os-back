import { NotFoundException } from '@nestjs/common';
import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  CARD_ID,
  UNKNOWN_ID,
  asFacade,
  createFakeFacade,
  fakeCardStatement,
  fakeStatementMovement,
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

describe('estados de cuenta de una tarjeta para el agente', () => {
  it('lee seis estados por defecto y no expone minimumSource', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_card_statement_list',
      { cardId: CARD_ID },
    )) as Record<string, unknown>;

    expect(facade.listCardStatementPage).toHaveBeenCalledWith(
      'user-1',
      CARD_ID,
      6,
    );
    expect(output.statements).toEqual([
      {
        statementId: 'statement-1',
        currency: 'DOP',
        cycleStart: '2026-11-21',
        cycleEnd: '2026-12-20',
        dueDate: '2027-01-05',
        closingBalance: '25000.00',
        minimumPayment: '2500.00',
        paidAmount: '0.00',
        remaining: '25000.00',
        status: 'CLOSED',
      },
    ]);
    expect(output.hasMore).toBe(false);
  });

  it('rechaza más de doce estados por lectura', async () => {
    const { provider, facade } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'finance_card_statement_list', {
        cardId: CARD_ID,
        limit: 13,
      }),
    ).rejects.toThrow();
    expect(facade.listCardStatementPage).not.toHaveBeenCalled();
  });

  it('acota los movimientos a 20 y los pagos a 10, con sus totales aparte', async () => {
    const { provider, facade } = createProvider();
    facade.getCardStatement.mockResolvedValueOnce({
      statement: fakeCardStatement(),
      movements: Array.from({ length: 25 }, (_, index) =>
        fakeStatementMovement({ id: `movement-${index}` }),
      ),
      payments: Array.from({ length: 14 }, (_, index) =>
        fakeStatementMovement({ id: `payment-${index}`, type: 'CARD_PAYMENT' }),
      ),
    });

    const output = (await provider.execute(
      CONTEXT,
      'finance_card_statement_get',
      { cardId: CARD_ID, statementId: 'statement-1' },
    )) as Record<string, unknown>;

    expect(output.movements).toHaveLength(20);
    expect(output.movementCount).toBe(25);
    expect(output.payments).toHaveLength(10);
    expect(output.paymentCount).toBe(14);
    expect((output.movements as Array<Record<string, unknown>>)[0]).toEqual({
      date: '2026-12-01',
      description: null,
      merchant: 'Farmacia',
      amount: '1500.00',
      currency: 'DOP',
      type: 'DEBIT',
      status: 'CONFIRMED',
    });
  });

  it('una tarjeta ajena responde no encontrada sin leer los estados', async () => {
    const { provider, facade } = createProvider();
    facade.listCards.mockResolvedValueOnce([]);

    await expect(
      provider.execute(CONTEXT, 'finance_card_statement_list', {
        cardId: UNKNOWN_ID,
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_OR_CARD_NOT_FOUND' });
    expect(facade.listCardStatementPage).not.toHaveBeenCalled();
  });

  it('un estado ajeno responde no encontrado con su código', async () => {
    const { provider, facade } = createProvider();
    facade.getCardStatement.mockRejectedValueOnce(
      new NotFoundException('Estado de cuenta no encontrado'),
    );

    await expect(
      provider.execute(CONTEXT, 'finance_card_statement_get', {
        cardId: CARD_ID,
        statementId: 'statement-ajeno',
      }),
    ).rejects.toMatchObject({ code: 'CARD_STATEMENT_NOT_FOUND' });
  });
});
