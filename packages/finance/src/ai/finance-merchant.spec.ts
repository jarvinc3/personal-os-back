import { NotFoundException } from '@nestjs/common';
import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  CATEGORY_ID,
  MERCHANT_ID,
  OTHER_MERCHANT_ID,
  UNKNOWN_ID,
  asFacade,
  createFakeFacade,
} from './finance-ai-spec-helpers';

const CONTEXT: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

const DISMISS_PAYLOAD = {
  merchantId: MERCHANT_ID,
  otherMerchantId: OTHER_MERCHANT_ID,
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

describe('comercios de Finanzas para el agente', () => {
  it('lista los comercios con su gasto del mes y los duplicados posibles', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(CONTEXT, 'finance_merchant_list', {
      search: 'súper',
      limit: 10,
    })) as Record<string, unknown>;

    expect(facade.listMerchantPage).toHaveBeenCalledWith('user-1', {
      limit: 10,
      search: 'súper',
    });
    expect(output.merchants).toEqual([
      expect.objectContaining({
        merchantId: MERCHANT_ID,
        name: 'Súper Nacional',
        monthSpend: '4500.00',
        monthMovements: 12,
        possibleDuplicates: 1,
      }),
    ]);
  });

  it('crea un comercio y lo deshace mandándolo a la papelera', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_merchant_create');

    expect(definition).toMatchObject({
      effect: 'WRITE',
      reversibility: 'REVERSIBLE',
      confirmation: 'USER_PREFERENCE',
    });
    expect(definition.undoOffered).toBeUndefined();

    const output = (await provider.execute(CONTEXT, 'finance_merchant_create', {
      name: 'Uber',
      categoryId: CATEGORY_ID,
      aliases: ['Uber Eats'],
    })) as Record<string, unknown>;

    expect(facade.createMerchant).toHaveBeenCalledWith('user-1', {
      name: 'Uber',
      categoryId: CATEGORY_ID,
      aliases: ['Uber Eats'],
    });
    expect(output).toMatchObject({
      merchantId: OTHER_MERCHANT_ID,
      name: 'Uber',
    });

    const { undo, undoCheck } = undoOf(provider, 'finance_merchant_create');
    const stored = { payload: { name: 'Uber' }, appliedResult: output };

    await expect(undoCheck(CONTEXT, stored)).resolves.toBeNull();
    await undo(CONTEXT, stored);

    expect(facade.deleteMerchant).toHaveBeenCalledWith(
      'user-1',
      OTHER_MERCHANT_ID,
    );
  });

  it('no deshace la creación si el comercio ya no está', async () => {
    const { provider, facade } = createProvider();
    const { undoCheck } = undoOf(provider, 'finance_merchant_create');
    facade.getMerchant.mockRejectedValueOnce(
      new NotFoundException('Comercio no encontrado'),
    );

    await expect(
      undoCheck(CONTEXT, {
        payload: { name: 'Uber' },
        appliedResult: { merchantId: OTHER_MERCHANT_ID },
      }),
    ).resolves.toBe('UNDO_TARGET_MISSING');
    expect(facade.deleteMerchant).not.toHaveBeenCalled();
  });

  it('no deshace una creación sin el comercio guardado en su resultado', async () => {
    const { provider } = createProvider();
    const { undo } = undoOf(provider, 'finance_merchant_create');

    await expect(
      undo(CONTEXT, { payload: { name: 'Uber' }, appliedResult: null }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_INVALID_ARGUMENTS' });
  });

  it('no crea un comercio con una categoría ajena', async () => {
    const { provider, facade } = createProvider();
    facade.listCategories.mockResolvedValueOnce([]);

    await expect(
      provider.execute(CONTEXT, 'finance_merchant_create', {
        name: 'Uber',
        categoryId: CATEGORY_ID,
      }),
    ).rejects.toMatchObject({ code: 'CATEGORY_NOT_FOUND' });
    expect(facade.createMerchant).not.toHaveBeenCalled();
  });

  it('descarta un duplicado y lo deshace con el DELETE de la misma ruta', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_merchant_duplicate_dismiss',
      DISMISS_PAYLOAD,
    )) as Record<string, unknown>;

    expect(facade.dismissMerchantDuplicate).toHaveBeenCalledWith(
      'user-1',
      MERCHANT_ID,
      OTHER_MERCHANT_ID,
    );
    expect(output).toEqual({ ...DISMISS_PAYLOAD, dismissed: true });

    const { undo } = undoOf(provider, 'finance_merchant_duplicate_dismiss');
    await undo(CONTEXT, { payload: DISMISS_PAYLOAD, appliedResult: output });

    expect(facade.undoDismissMerchantDuplicate).toHaveBeenCalledWith(
      'user-1',
      MERCHANT_ID,
      OTHER_MERCHANT_ID,
    );
  });

  it('no deshace el descarte si el par ya no está descartado', async () => {
    const { provider, facade } = createProvider();
    const { undoCheck } = undoOf(
      provider,
      'finance_merchant_duplicate_dismiss',
    );
    facade.dismissedMerchantPairs.mockResolvedValueOnce(
      new Map([[MERCHANT_ID, new Set<string>()]]),
    );

    await expect(
      undoCheck(CONTEXT, { payload: DISMISS_PAYLOAD, appliedResult: null }),
    ).resolves.toBe('UNDO_TARGET_CHANGED');
  });

  it('deshace el descarte mientras el par siga descartado', async () => {
    const { provider, facade } = createProvider();
    const { undoCheck } = undoOf(
      provider,
      'finance_merchant_duplicate_dismiss',
    );
    facade.dismissedMerchantPairs.mockResolvedValueOnce(
      new Map([[MERCHANT_ID, new Set([OTHER_MERCHANT_ID])]]),
    );

    await expect(
      undoCheck(CONTEXT, { payload: DISMISS_PAYLOAD, appliedResult: null }),
    ).resolves.toBeNull();
  });

  it('un comercio ajeno responde no encontrado antes de descartar el par', async () => {
    const { provider, facade } = createProvider();
    facade.getMerchant.mockRejectedValueOnce(
      new NotFoundException('Comercio no encontrado'),
    );

    await expect(
      provider.execute(CONTEXT, 'finance_merchant_duplicate_dismiss', {
        merchantId: UNKNOWN_ID,
        otherMerchantId: OTHER_MERCHANT_ID,
      }),
    ).rejects.toMatchObject({ code: 'MERCHANT_NOT_FOUND' });
    expect(facade.dismissMerchantDuplicate).not.toHaveBeenCalled();
  });
});
