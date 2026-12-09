import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import { asFacade, createFakeFacade } from './finance-ai-spec-helpers';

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

describe('patrimonio del agente', () => {
  it('devuelve los totales y el desglose por moneda sin las líneas de producto', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_balance_sheet',
      {},
    )) as Record<string, unknown>;

    expect(facade.getBalanceSheet).toHaveBeenCalledWith('user-1');
    expect(output).toEqual({
      asOf: '2026-12-10',
      rateDate: '2026-12-10',
      baseCurrency: 'DOP',
      status: 'COMPLETE',
      netWorth: '1000.00',
      totalAssets: '1500.00',
      totalLiabilities: '500.00',
      assets: { accounts: '1000.00', cash: '500.00', receivables: '0.00' },
      liabilities: { creditCards: '500.00', loans: '0.00' },
      issues: [],
      byCurrency: [
        {
          currency: 'DOP',
          assets: '1500.00',
          available: '1500.00',
          receivables: '0.00',
          liabilities: '500.00',
          netWorth: '1000.00',
        },
      ],
    });
    expect(output).not.toHaveProperty('institutions');
    expect(output).not.toHaveProperty('breakdown');
  });

  it('con el balance incompleto dice qué falta y no da un patrimonio definitivo', async () => {
    const { provider, facade } = createProvider();
    facade.getBalanceSheet.mockResolvedValueOnce({
      asOf: '2026-12-10',
      rateDate: '2026-12-10',
      baseCurrency: 'DOP',
      global: {
        status: 'INCOMPLETE',
        assets: { accounts: '0.00', cash: '0.00', receivables: '0.00' },
        liabilities: { creditCards: null, loans: '0.00' },
        totalAssets: '0.00',
        totalLiabilities: null,
        netWorth: null,
        byCurrency: [],
        issues: [
          { code: 'MISSING_CREDIT_LIMIT', cardId: 'card-1', currency: 'DOP' },
        ],
      },
      institutions: [],
      cash: {},
      breakdown: { byCurrency: [], totals: {} },
    });

    const output = (await provider.execute(
      CONTEXT,
      'finance_balance_sheet',
      {},
    )) as Record<string, unknown>;

    expect(output).toMatchObject({
      status: 'INCOMPLETE',
      netWorth: null,
      totalLiabilities: null,
      liabilities: { creditCards: null, loans: '0.00' },
      issues: [
        { code: 'MISSING_CREDIT_LIMIT', cardId: 'card-1', currency: 'DOP' },
      ],
    });
  });

  it('una tasa faltante se informa como issue sin tarjeta', async () => {
    const { provider, facade } = createProvider();
    facade.getBalanceSheet.mockResolvedValueOnce({
      asOf: '2026-12-10',
      rateDate: '2026-12-10',
      baseCurrency: 'DOP',
      global: {
        status: 'INCOMPLETE',
        assets: { accounts: '0.00', cash: '0.00', receivables: '0.00' },
        liabilities: { creditCards: '0.00', loans: '0.00' },
        totalAssets: '0.00',
        totalLiabilities: '0.00',
        netWorth: null,
        byCurrency: [],
        issues: [{ code: 'MISSING_RATE', currency: 'USD' }],
      },
      institutions: [],
      cash: {},
      breakdown: { byCurrency: [], totals: {} },
    });

    const output = (await provider.execute(
      CONTEXT,
      'finance_balance_sheet',
      {},
    )) as Record<string, unknown>;

    expect(output.issues).toEqual([
      { code: 'MISSING_RATE', currency: 'USD', cardId: null },
    ]);
  });
});
