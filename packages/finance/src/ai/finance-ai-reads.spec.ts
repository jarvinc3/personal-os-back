import { NotFoundException } from '@nestjs/common';
import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  ACCOUNT_ID,
  CATEGORY_ID,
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

describe('lecturas de Finanzas para el agente', () => {
  it('declara las seis lecturas del lote 1 sin política de acción', () => {
    const { provider } = createProvider();
    const reads = provider
      .describe()
      .filter((definition) => definition.effect === 'READ')
      .map((definition) => definition.id);

    expect(reads).toEqual(
      expect.arrayContaining([
        'finance_transaction_list',
        'finance_transaction_get',
        'finance_account_list',
        'finance_card_list',
        'finance_category_list',
        'finance_spending_by_category',
      ]),
    );
    for (const id of reads) {
      expect(definitionOf(provider, id).actionPolicy).toBeUndefined();
    }
  });

  it('lista los movimientos del mes con tope de página y nombre de categoría', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_transaction_list',
      { month: '2026-12' },
    )) as Record<string, unknown>;

    expect(facade.listTransactions).toHaveBeenCalledWith('user-1', {
      limit: 20,
      dateFrom: '2026-12-01T00:00:00.000Z',
      dateTo: '2026-12-31T23:59:59.999Z',
    });
    expect(output).toMatchObject({
      month: '2026-12',
      hasMore: false,
      nextCursor: null,
    });
    expect((output.items as Record<string, unknown>[])[0]).toMatchObject({
      transactionId: TRANSACTION_ID,
      amount: '450.00',
      categoryName: 'Súper',
      accountName: 'Ahorro',
    });
  });

  it('pasa los filtros de cuenta, tarjeta, categoría, tipo, estado y texto', async () => {
    const { provider, facade } = createProvider();

    await provider.execute(CONTEXT, 'finance_transaction_list', {
      dateFrom: '2026-12-01',
      dateTo: '2026-12-15',
      accountId: ACCOUNT_ID,
      cardId: UNKNOWN_ID,
      categoryId: CATEGORY_ID,
      type: 'DEBIT',
      status: 'PENDING',
      search: 'súper',
      limit: 5,
    });

    expect(facade.listTransactions).toHaveBeenCalledWith('user-1', {
      limit: 5,
      dateFrom: '2026-12-01T00:00:00.000Z',
      dateTo: '2026-12-15T23:59:59.999Z',
      accountId: ACCOUNT_ID,
      cardId: UNKNOWN_ID,
      categoryId: CATEGORY_ID,
      type: 'DEBIT',
      status: 'PENDING',
      search: 'súper',
    });
  });

  it('rechaza una página fuera del tope acotado y el mes junto a un rango', async () => {
    const { provider } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'finance_transaction_list', { limit: 500 }),
    ).rejects.toThrow();
    await expect(
      provider.execute(CONTEXT, 'finance_transaction_list', {
        month: '2026-12',
        dateFrom: '2026-12-01',
      }),
    ).rejects.toThrow();
  });

  it('responde no encontrado cuando el movimiento es de otra cuenta', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockRejectedValue(
      new NotFoundException('Transacción no encontrada'),
    );

    await expect(
      provider.execute(CONTEXT, 'finance_transaction_get', {
        transactionId: TRANSACTION_ID,
      }),
    ).rejects.toMatchObject({ code: 'TRANSACTION_NOT_FOUND' });
  });

  it('lista solo las cuentas y tarjetas activas del usuario', async () => {
    const { provider, facade } = createProvider();
    facade.listAccounts.mockResolvedValue([
      {
        id: ACCOUNT_ID,
        name: 'Ahorro',
        institutionName: 'Banco Uno',
        type: 'SAVINGS',
        currency: 'DOP',
        balance: '1000',
        freeBalance: '1000',
        isActive: true,
      },
      {
        id: UNKNOWN_ID,
        name: 'Vieja',
        institutionName: 'Banco Uno',
        type: 'SAVINGS',
        currency: 'DOP',
        balance: '0',
        freeBalance: '0',
        isActive: false,
      },
    ] as never);

    const output = (await provider.execute(
      CONTEXT,
      'finance_account_list',
      {},
    )) as { accounts: { accountId: string; balance: string }[] };

    expect(output.accounts).toEqual([
      expect.objectContaining({ accountId: ACCOUNT_ID, balance: '1000.00' }),
    ]);
  });

  it('lista las categorías del tipo pedido', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(CONTEXT, 'finance_category_list', {
      type: 'INCOME',
    })) as { categories: { categoryId: string }[] };

    expect(facade.listCategories).toHaveBeenCalledWith('user-1', 'INCOME');
    expect(output.categories[0]).toMatchObject({
      categoryId: CATEGORY_ID,
      name: 'Súper',
    });
  });

  it('reparte el gasto del mes por categoría, de mayor a menor', async () => {
    const { provider } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_spending_by_category',
      { month: '2026-12' },
    )) as {
      month: string;
      baseCurrency: string;
      total: string;
      categories: { name: string; total: string; share: number }[];
    };

    expect(output).toMatchObject({
      month: '2026-12',
      baseCurrency: 'DOP',
      total: '500.00',
    });
    expect(output.categories).toEqual([
      { categoryId: CATEGORY_ID, name: 'Súper', total: '400.00', share: 80 },
      {
        categoryId: null,
        name: 'Sin categoría',
        total: '100.00',
        share: 20,
      },
    ]);
  });

  it('devuelve el movimiento pedido con su categoría', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockResolvedValue(
      fakeTransaction({ merchant: null, description: 'Cena' }),
    );

    const output = (await provider.execute(CONTEXT, 'finance_transaction_get', {
      transactionId: TRANSACTION_ID,
    })) as Record<string, unknown>;

    expect(output).toMatchObject({
      transactionId: TRANSACTION_ID,
      description: 'Cena',
      merchant: null,
      status: 'CONFIRMED',
    });
  });
});
