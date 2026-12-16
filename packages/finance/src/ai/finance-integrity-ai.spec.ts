import { NotFoundException } from '@nestjs/common';
import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  ACCOUNT_ID,
  CARD_ID,
  UNKNOWN_ID,
  asFacade,
  createFakeFacade,
  fakeDrift,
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

describe('herramientas de integridad de saldos', () => {
  it('consulta los saldos desviados sin pedir confirmación', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_integrity_check',
      {},
    )) as Record<string, unknown>;

    expect(facade.checkIntegrity).toHaveBeenCalledWith('user-1', undefined);
    expect(output.drifts).toEqual([
      expect.objectContaining({
        id: 'drift-1',
        storedBalance: '1000.00',
        expectedBalance: '1200.00',
      }),
    ]);
    await expect(
      provider.execute(CONTEXT, 'finance_integrity_check', {
        accountId: ACCOUNT_ID,
      }),
    ).resolves.toBeDefined();
    expect(facade.checkIntegrity).toHaveBeenLastCalledWith('user-1', {
      accountId: ACCOUNT_ID,
    });
    await expect(
      provider.execute(CONTEXT, 'finance_integrity_check', {
        accountId: ACCOUNT_ID,
        cardId: CARD_ID,
      }),
    ).rejects.toThrow();
  });

  it('responde no encontrado si el producto revisado es ajeno', async () => {
    const { provider, facade } = createProvider();
    facade.checkIntegrity.mockRejectedValue(new NotFoundException());

    await expect(
      provider.execute(CONTEXT, 'finance_integrity_check', {
        accountId: UNKNOWN_ID,
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_OR_CARD_NOT_FOUND' });
  });

  it('recalcula mostrando guardado y recalculado con aviso irreversible', async () => {
    const { provider, facade } = createProvider();
    const preview = await previewOf(provider, 'finance_integrity_recalculate')(
      CONTEXT,
      { accountId: ACCOUNT_ID },
    );

    expect(preview.summary).toContain('Ahorro');
    expect(preview.summary).toContain('1 saldo desviado');
    expect(preview.examples[0].detail).toContain('DOP 1,000.00');
    expect(preview.examples[0].detail).toContain('DOP 1,200.00');
    expect(preview.warnings[0]).toContain('no se puede deshacer');

    await expect(
      definitionOf(provider, 'finance_integrity_recalculate').handler?.(
        CONTEXT,
        { accountId: ACCOUNT_ID },
      ),
    ).resolves.toMatchObject({ corrected: true, balance: '1200.00' });
    expect(facade.recalculateIntegrity).toHaveBeenCalledWith('user-1', {
      accountId: ACCOUNT_ID,
    });
  });

  it('exige moneda para recalcular una tarjeta y rechaza destinos ambiguos', async () => {
    const { provider, facade } = createProvider();
    facade.checkIntegrity.mockResolvedValue({
      drifts: [fakeDrift({ accountId: null, cardId: CARD_ID })],
    });

    await expect(
      definitionOf(provider, 'finance_integrity_recalculate').handler?.(
        CONTEXT,
        { cardId: CARD_ID },
      ),
    ).rejects.toThrow();
    await expect(
      definitionOf(provider, 'finance_integrity_recalculate').handler?.(
        CONTEXT,
        { cardId: CARD_ID, currency: 'USD' },
      ),
    ).resolves.toBeDefined();
    expect(facade.recalculateIntegrity).toHaveBeenLastCalledWith('user-1', {
      cardId: CARD_ID,
      currency: 'USD',
    });
    await expect(
      definitionOf(provider, 'finance_integrity_recalculate').handler?.(
        CONTEXT,
        { accountId: ACCOUNT_ID, cardId: CARD_ID, currency: 'USD' },
      ),
    ).rejects.toThrow();
  });

  it('responde no encontrado si el saldo a recalcular es ajeno', async () => {
    const { provider, facade } = createProvider();
    facade.recalculateIntegrity.mockRejectedValue(new NotFoundException());

    await expect(
      definitionOf(provider, 'finance_integrity_recalculate').handler?.(
        CONTEXT,
        { accountId: UNKNOWN_ID },
      ),
    ).rejects.toMatchObject({ code: 'ACCOUNT_OR_CARD_NOT_FOUND' });
  });
});
