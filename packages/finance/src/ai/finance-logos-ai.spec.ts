import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  INSTITUTION_UUID,
  MERCHANT_ID,
  SUBSCRIPTION_ID,
  UNKNOWN_ID,
  asFacade,
  createFakeFacade,
  fakeMerchant,
  fakeSubscription,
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

function undoOf(provider: FinanceAiCapabilities, id: string) {
  const definition = definitionOf(provider, id);
  if (!definition.undo || !definition.undoCheck) {
    throw new Error(`${id} no declara deshacer`);
  }
  return { undo: definition.undo, undoCheck: definition.undoCheck };
}

describe('herramientas de marcas y logos', () => {
  it('busca marcas por nombre y acota la respuesta', async () => {
    const { provider, facade } = createProvider();
    facade.searchBrands.mockResolvedValue(
      Array.from({ length: 15 }, (_, index) => ({
        name: `Marca ${index}`,
        domain: `marca${index}.com`,
      })),
    );

    const output = (await provider.execute(CONTEXT, 'brand_search', {
      query: 'Netflix',
    })) as Record<string, unknown>;

    expect(facade.searchBrands).toHaveBeenCalledWith('Netflix');
    expect(output.brands).toHaveLength(10);
    await expect(
      provider.execute(CONTEXT, 'brand_search', { query: 'a' }),
    ).rejects.toThrow();
  });

  it('pone el logo de una institución desde su dominio y lo deshace', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_institution_logo_set');

    const preview = await previewOf(provider, 'finance_institution_logo_set')(
      CONTEXT,
      { institutionId: INSTITUTION_UUID, domain: 'bhd.com.do' },
    );
    expect(preview.summary).toContain('Banco Uno');
    expect(preview.summary).toContain('bhd.com.do');

    const applied = (await definition.handler?.(CONTEXT, {
      institutionId: INSTITUTION_UUID,
      domain: 'bhd.com.do',
    })) as Record<string, unknown>;
    expect(facade.updateInstitution).toHaveBeenCalledWith(
      'user-1',
      INSTITUTION_UUID,
      { domain: 'bhd.com.do' },
    );
    expect(applied).toMatchObject({
      id: INSTITUTION_UUID,
      domain: 'bhd.com.do',
      previousDomain: null,
    });

    const { undo, undoCheck } = undoOf(
      provider,
      'finance_institution_logo_set',
    );
    facade.lookupInstitution.mockResolvedValue({
      id: INSTITUTION_UUID,
      name: 'Banco Uno',
      domain: 'bhd.com.do',
    });
    await expect(
      undoCheck(CONTEXT, {
        payload: { institutionId: INSTITUTION_UUID },
        appliedResult: applied,
        executedAt: new Date(),
      }),
    ).resolves.toBeNull();
    await undo(CONTEXT, {
      payload: { institutionId: INSTITUTION_UUID },
      appliedResult: applied,
      executedAt: new Date(),
    });
    expect(facade.updateInstitution).toHaveBeenLastCalledWith(
      'user-1',
      INSTITUTION_UUID,
      { domain: null },
    );

    facade.lookupInstitution.mockResolvedValue({
      id: INSTITUTION_UUID,
      name: 'Banco Uno',
      domain: 'otra.com',
    });
    await expect(
      undoCheck(CONTEXT, {
        payload: { institutionId: INSTITUTION_UUID },
        appliedResult: applied,
        executedAt: new Date(),
      }),
    ).resolves.toBe('UNDO_TARGET_CHANGED');
  });

  it('pone y quita el logo de un comercio mostrando su vista previa', async () => {
    const { provider, facade } = createProvider();
    const setDefinition = definitionOf(provider, 'finance_merchant_logo_set');

    const preview = await previewOf(provider, 'finance_merchant_logo_set')(
      CONTEXT,
      { merchantId: MERCHANT_ID, domain: 'netflix.com' },
    );
    expect(preview.summary).toContain('Súper Nacional');
    expect(preview.warnings).toEqual([]);

    const applied = (await setDefinition.handler?.(CONTEXT, {
      merchantId: MERCHANT_ID,
      domain: 'netflix.com',
    })) as Record<string, unknown>;
    expect(facade.updateMerchant).toHaveBeenCalledWith('user-1', MERCHANT_ID, {
      domain: 'netflix.com',
    });
    expect(applied).toMatchObject({ previousDomain: null });

    const { undo, undoCheck } = undoOf(provider, 'finance_merchant_logo_set');
    facade.getMerchant.mockResolvedValue(
      fakeMerchant({ domain: 'netflix.com' }),
    );
    await expect(
      undoCheck(CONTEXT, {
        payload: { merchantId: MERCHANT_ID },
        appliedResult: applied,
        executedAt: new Date(),
      }),
    ).resolves.toBeNull();
    await undo(CONTEXT, {
      payload: { merchantId: MERCHANT_ID },
      appliedResult: applied,
      executedAt: new Date(),
    });
    expect(facade.updateMerchant).toHaveBeenLastCalledWith(
      'user-1',
      MERCHANT_ID,
      { domain: null },
    );

    const deleteDefinition = definitionOf(
      provider,
      'finance_merchant_logo_delete',
    );
    const deletePreview = await previewOf(
      provider,
      'finance_merchant_logo_delete',
    )(CONTEXT, { merchantId: MERCHANT_ID });
    expect(deletePreview.summary).toContain('Se quita el logo propio');
    expect(deletePreview.warnings[0]).toContain('no se puede deshacer');
    await expect(
      deleteDefinition.handler?.(CONTEXT, { merchantId: MERCHANT_ID }),
    ).resolves.toMatchObject({ id: MERCHANT_ID });
    expect(facade.deleteMerchantLogo).toHaveBeenCalledWith(
      'user-1',
      MERCHANT_ID,
    );
  });

  it('pone el logo de una suscripción desde su dominio y lo deshace', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_subscription_logo_set');
    facade.getSubscription.mockResolvedValue(
      fakeSubscription({ domain: null }),
    );

    const preview = await previewOf(provider, 'finance_subscription_logo_set')(
      CONTEXT,
      { subscriptionId: SUBSCRIPTION_ID, domain: 'netflix.com' },
    );
    expect(preview.summary).toContain('Netflix');

    const applied = (await definition.handler?.(CONTEXT, {
      subscriptionId: SUBSCRIPTION_ID,
      domain: 'netflix.com',
    })) as Record<string, unknown>;
    expect(facade.updateSubscription).toHaveBeenCalledWith(
      'user-1',
      SUBSCRIPTION_ID,
      { domain: 'netflix.com' },
    );
    expect(applied).toMatchObject({ previousDomain: null });

    const { undo, undoCheck } = undoOf(
      provider,
      'finance_subscription_logo_set',
    );
    facade.getSubscription.mockResolvedValue(
      fakeSubscription({ domain: 'netflix.com' }),
    );
    await expect(
      undoCheck(CONTEXT, {
        payload: { subscriptionId: SUBSCRIPTION_ID },
        appliedResult: applied,
        executedAt: new Date(),
      }),
    ).resolves.toBeNull();
    await undo(CONTEXT, {
      payload: { subscriptionId: SUBSCRIPTION_ID },
      appliedResult: applied,
      executedAt: new Date(),
    });
    expect(facade.updateSubscription).toHaveBeenLastCalledWith(
      'user-1',
      SUBSCRIPTION_ID,
      { domain: '' },
    );
  });

  it('rechaza dominios inválidos y entidades ajenas en todas las herramientas de logo', async () => {
    const { provider, facade } = createProvider();

    await expect(
      definitionOf(provider, 'finance_institution_logo_set').handler?.(
        CONTEXT,
        { institutionId: INSTITUTION_UUID, domain: 'no es un dominio' },
      ),
    ).rejects.toThrow();
    facade.lookupInstitution.mockResolvedValueOnce(null);
    await expect(
      definitionOf(provider, 'finance_institution_logo_set').handler?.(
        CONTEXT,
        { institutionId: UNKNOWN_ID, domain: 'bhd.com.do' },
      ),
    ).rejects.toMatchObject({ code: 'INSTITUTION_NOT_FOUND' });

    facade.getMerchant.mockRejectedValue(new NotFoundException());
    await expect(
      definitionOf(provider, 'finance_merchant_logo_set').handler?.(CONTEXT, {
        merchantId: UNKNOWN_ID,
        domain: 'netflix.com',
      }),
    ).rejects.toMatchObject({ code: 'MERCHANT_NOT_FOUND' });
    await expect(
      definitionOf(provider, 'finance_merchant_logo_delete').handler?.(
        CONTEXT,
        { merchantId: UNKNOWN_ID },
      ),
    ).rejects.toMatchObject({ code: 'MERCHANT_NOT_FOUND' });

    facade.getSubscription.mockRejectedValue(new NotFoundException());
    await expect(
      definitionOf(provider, 'finance_subscription_logo_set').handler?.(
        CONTEXT,
        { subscriptionId: UNKNOWN_ID, domain: 'netflix.com' },
      ),
    ).rejects.toMatchObject({ code: 'SUBSCRIPTION_NOT_FOUND' });
  });

  it('traduce el dominio que el dominio rechaza a argumentos inválidos', async () => {
    const { provider, facade } = createProvider();
    facade.updateMerchant.mockRejectedValue(
      new BadRequestException('Dominio inválido'),
    );

    await expect(
      definitionOf(provider, 'finance_merchant_logo_set').handler?.(CONTEXT, {
        merchantId: MERCHANT_ID,
        domain: 'netflix.com',
      }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_INVALID_ARGUMENTS' });
  });
});
