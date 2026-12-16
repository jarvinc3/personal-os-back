import {
  BadRequestException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  ACCOUNT_ID,
  CARD_ID,
  RECONCILIATION_ID,
  UNKNOWN_ID,
  asFacade,
  createFakeFacade,
  fakeReconciliation,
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

function definitionOf(provider: FinanceAiCapabilities, id: string) {
  const definition = provider.describe().find((item) => item.id === id);
  if (!definition) {
    throw new Error(`Finance no declara ${id}`);
  }
  return definition;
}

function previewOf(provider: FinanceAiCapabilities, id: string) {
  const preview = definitionOf(provider, id).preview;
  if (!preview) {
    throw new Error(`${id} no declara vista previa`);
  }
  return preview;
}

describe('herramientas de conciliaciones', () => {
  it('consulta el estado del mes con sus conteos', async () => {
    const { provider, facade } = createProvider();
    facade.getReconciliationStatus.mockResolvedValue({
      month: '2026-12',
      items: [
        {
          key: `account:${ACCOUNT_ID}`,
          kind: 'account',
          accountId: ACCOUNT_ID,
          cardId: null,
          currency: 'DOP',
          name: 'Ahorro',
          institutionName: 'Banco Uno',
          balance: '1000.00',
          reconciled: true,
          lastReconciledAt: '2026-12-01T12:00:00.000Z',
        },
      ],
      reconciledCount: 1,
      pendingCount: 0,
    });

    const output = (await provider.execute(
      CONTEXT,
      'finance_reconciliation_status',
      { month: '2026-12' },
    )) as Record<string, unknown>;

    expect(facade.getReconciliationStatus).toHaveBeenCalledWith(
      'user-1',
      '2026-12',
    );
    expect(output).toMatchObject({
      month: '2026-12',
      reconciledCount: 1,
      pendingCount: 0,
      items: [expect.objectContaining({ name: 'Ahorro', reconciled: true })],
    });
    await expect(
      provider.execute(CONTEXT, 'finance_reconciliation_status', {
        month: '12-2026',
      }),
    ).rejects.toThrow();
  });

  it('lista el historial de un producto y valida el destino y el cursor', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_reconciliation_list',
      { accountId: ACCOUNT_ID, limit: 5 },
    )) as Record<string, unknown>;
    expect(facade.listReconciliations).toHaveBeenCalledWith('user-1', {
      accountId: ACCOUNT_ID,
      limit: 5,
    });
    expect(output.items).toEqual([
      expect.objectContaining({
        reconciliationId: RECONCILIATION_ID,
        adjustments: [
          expect.objectContaining({ adjustmentId: 'adjustment-1' }),
        ],
      }),
    ]);

    await expect(
      provider.execute(CONTEXT, 'finance_reconciliation_list', {
        accountId: ACCOUNT_ID,
        cardId: CARD_ID,
      }),
    ).rejects.toThrow();

    facade.listReconciliations.mockRejectedValue(
      new BadRequestException('cursor inválido'),
    );
    await expect(
      provider.execute(CONTEXT, 'finance_reconciliation_list', {
        cardId: CARD_ID,
        cursor: 'cursor-malo',
      }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_INVALID_ARGUMENTS' });
  });

  it('lee una conciliación y responde no encontrada si es ajena', async () => {
    const { provider, facade } = createProvider();

    await expect(
      provider.execute(CONTEXT, 'finance_reconciliation_get', {
        reconciliationId: RECONCILIATION_ID,
      }),
    ).resolves.toMatchObject({
      reconciliationId: RECONCILIATION_ID,
      currency: 'DOP',
      difference: '-200.00',
    });

    facade.getReconciliation.mockRejectedValue(new NotFoundException());
    await expect(
      provider.execute(CONTEXT, 'finance_reconciliation_get', {
        reconciliationId: UNKNOWN_ID,
      }),
    ).rejects.toMatchObject({ code: 'RECONCILIATION_NOT_FOUND' });
  });

  it('borra una conciliación mostrando los saldos antes y después', async () => {
    const { provider, facade } = createProvider();

    const preview = await previewOf(provider, 'finance_reconciliation_delete')(
      CONTEXT,
      { reconciliationId: RECONCILIATION_ID },
    );
    expect(preview.summary).toContain('Se borra la conciliación de Ahorro');
    expect(preview.summary).toContain('DOP 1,000.00');
    expect(preview.summary).toContain('DOP 1,200.00');
    expect(preview.examples).toHaveLength(2);
    expect(preview.total).toBe(2);
    expect(preview.warnings[0]).toContain('no se puede deshacer');

    await expect(
      definitionOf(provider, 'finance_reconciliation_delete').handler?.(
        CONTEXT,
        { reconciliationId: RECONCILIATION_ID },
      ),
    ).resolves.toMatchObject({
      reconciliationId: RECONCILIATION_ID,
      deleted: true,
    });
    expect(facade.deleteReconciliation).toHaveBeenCalledWith(
      'user-1',
      RECONCILIATION_ID,
    );
  });

  it('explica por qué no se puede borrar una conciliación que no es la última', async () => {
    const { provider, facade } = createProvider();
    facade.deleteReconciliation.mockRejectedValue(
      new UnprocessableEntityException(
        'Solo se puede borrar la última conciliación del producto',
      ),
    );

    await expect(
      definitionOf(provider, 'finance_reconciliation_delete').handler?.(
        CONTEXT,
        { reconciliationId: RECONCILIATION_ID },
      ),
    ).rejects.toMatchObject({ code: 'RECONCILIATION_NOT_LATEST' });
  });

  it('responde no encontrada al borrar una conciliación ajena', async () => {
    const { provider, facade } = createProvider();
    facade.getReconciliation.mockRejectedValue(new NotFoundException());
    expect(fakeReconciliation().id).toBe(RECONCILIATION_ID);

    await expect(
      previewOf(provider, 'finance_reconciliation_delete')(CONTEXT, {
        reconciliationId: RECONCILIATION_ID,
      }),
    ).rejects.toMatchObject({ code: 'RECONCILIATION_NOT_FOUND' });
  });
});
