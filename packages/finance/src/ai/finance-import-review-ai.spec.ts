import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  ACCOUNT_ID,
  CARD_ID,
  IMPORT_REVIEW_ID,
  TRANSACTION_ID,
  UNKNOWN_ID,
  asFacade,
  createFakeFacade,
  fakeImportReview,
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

describe('herramientas de revisión de importaciones de correo', () => {
  it('lista los imports por revisar con su candidato', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_import_review_list',
      {},
    )) as Record<string, unknown>;

    expect(facade.listImportReview).toHaveBeenCalledWith('user-1');
    expect(output.items).toEqual([
      expect.objectContaining({
        importId: IMPORT_REVIEW_ID,
        reviewReason: 'TRANSACTION_DATE_SUGGESTED',
        candidate: expect.objectContaining({
          transaction: expect.objectContaining({ amount: 250.75 }),
        }),
      }),
    ]);
  });

  it('resuelve un import con la acción pedida y responde no encontrado si es ajeno', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_import_review_resolve');

    const output = (await definition.handler?.(CONTEXT, {
      importId: IMPORT_REVIEW_ID,
      action: 'SET_DATE',
      transactionDate: '2026-11-01T12:00:00.000Z',
    })) as Record<string, unknown>;
    expect(facade.resolveImportReview).toHaveBeenCalledWith(
      'user-1',
      IMPORT_REVIEW_ID,
      { action: 'SET_DATE', transactionDate: '2026-11-01T12:00:00.000Z' },
    );
    expect(output).toMatchObject({
      importId: IMPORT_REVIEW_ID,
      outcome: 'IMPORTED',
    });

    await definition.handler?.(CONTEXT, {
      importId: IMPORT_REVIEW_ID,
      action: 'CONFIRM_CARD_PAYMENT',
      cardId: CARD_ID,
    });
    expect(facade.resolveImportReview).toHaveBeenCalledWith(
      'user-1',
      IMPORT_REVIEW_ID,
      { action: 'CONFIRM_CARD_PAYMENT', cardId: CARD_ID },
    );

    facade.getImportReview.mockRejectedValue(new NotFoundException());
    await expect(
      definition.handler?.(CONTEXT, {
        importId: IMPORT_REVIEW_ID,
        action: 'DISCARD',
        reason: 'No es mío',
      }),
    ).rejects.toMatchObject({ code: 'IMPORT_REVIEW_NOT_FOUND' });
  });

  it('publica la vista previa del movimiento que crea, enlaza o descarta', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockResolvedValue(
      fakeTransaction({ amount: '2600.00', merchant: 'Súper' }),
    );

    const datePreview = await previewOf(
      provider,
      'finance_import_review_resolve',
    )(CONTEXT, {
      importId: IMPORT_REVIEW_ID,
      action: 'SET_DATE',
      transactionDate: '2026-10-30',
    });
    expect(datePreview.summary).toContain('2026-10-30');
    expect(datePreview.examples[0].detail).toContain('DOP 250.75');
    expect(datePreview.warnings[0]).toContain('no se puede deshacer');

    const destinationPreview = await previewOf(
      provider,
      'finance_import_review_resolve',
    )(CONTEXT, {
      importId: IMPORT_REVIEW_ID,
      action: 'SET_DESTINATION',
      accountId: ACCOUNT_ID,
    });
    expect(destinationPreview.summary).toContain('la cuenta Ahorro');

    const reversalPreview = await previewOf(
      provider,
      'finance_import_review_resolve',
    )(CONTEXT, {
      importId: IMPORT_REVIEW_ID,
      action: 'LINK_REVERSAL',
      originalTransactionId: TRANSACTION_ID,
    });
    expect(reversalPreview.summary).toContain('Súper');
    expect(reversalPreview.examples).toHaveLength(2);

    const confirmPreview = await previewOf(
      provider,
      'finance_import_review_resolve',
    )(CONTEXT, {
      importId: IMPORT_REVIEW_ID,
      action: 'CONFIRM_CARD_PAYMENT',
      cardId: CARD_ID,
    });
    expect(confirmPreview.summary).toContain('confirma el pago de tarjeta');
    expect(confirmPreview.summary).toContain('Visa Oro');
    expect(confirmPreview.warnings[0]).toContain('no se puede deshacer');

    const discardPreview = await previewOf(
      provider,
      'finance_import_review_resolve',
    )(CONTEXT, {
      importId: IMPORT_REVIEW_ID,
      action: 'DISCARD',
      reason: 'No corresponde',
    });
    expect(discardPreview.summary).toContain('no se crea ningún movimiento');
    expect(discardPreview.warnings[0]).toContain('no se puede deshacer');
  });

  it('exige los datos que cada acción necesita', async () => {
    const { provider } = createProvider();
    const resolve = definitionOf(provider, 'finance_import_review_resolve');

    await expect(
      resolve.handler?.(CONTEXT, {
        importId: IMPORT_REVIEW_ID,
        action: 'SET_DATE',
      }),
    ).rejects.toThrow();
    await expect(
      resolve.handler?.(CONTEXT, {
        importId: IMPORT_REVIEW_ID,
        action: 'SET_DESTINATION',
      }),
    ).rejects.toThrow();
    await expect(
      resolve.handler?.(CONTEXT, {
        importId: IMPORT_REVIEW_ID,
        action: 'DISCARD',
      }),
    ).rejects.toThrow();
    await expect(
      resolve.handler?.(CONTEXT, {
        importId: IMPORT_REVIEW_ID,
        action: 'LINK_REVERSAL',
      }),
    ).rejects.toThrow();
  });

  it('responde no encontrado si el destino o el movimiento original son ajenos', async () => {
    const { provider, facade } = createProvider();
    const resolve = definitionOf(provider, 'finance_import_review_resolve');

    await expect(
      resolve.handler?.(CONTEXT, {
        importId: IMPORT_REVIEW_ID,
        action: 'SET_DESTINATION',
        accountId: UNKNOWN_ID,
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_OR_CARD_NOT_FOUND' });
    await expect(
      resolve.handler?.(CONTEXT, {
        importId: IMPORT_REVIEW_ID,
        action: 'SET_DESTINATION',
        cardId: UNKNOWN_ID,
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_OR_CARD_NOT_FOUND' });

    facade.getTransaction.mockRejectedValue(new NotFoundException());
    await expect(
      resolve.handler?.(CONTEXT, {
        importId: IMPORT_REVIEW_ID,
        action: 'LINK_REVERSAL',
        originalTransactionId: TRANSACTION_ID,
      }),
    ).rejects.toMatchObject({ code: 'TRANSACTION_NOT_FOUND' });
    await expect(
      resolve.handler?.(CONTEXT, {
        importId: IMPORT_REVIEW_ID,
        action: 'SET_DESTINATION',
        cardId: CARD_ID,
      }),
    ).resolves.toBeDefined();
  });

  it('traduce el import que ya no está en revisión o sigue sin resolverse', async () => {
    const { provider, facade } = createProvider();
    const resolve = definitionOf(provider, 'finance_import_review_resolve');

    facade.resolveImportReview.mockRejectedValueOnce(
      new ConflictException('ya resuelto'),
    );
    await expect(
      resolve.handler?.(CONTEXT, {
        importId: IMPORT_REVIEW_ID,
        action: 'DISCARD',
        reason: 'No corresponde',
      }),
    ).rejects.toMatchObject({ code: 'IMPORT_REVIEW_NOT_RESOLVABLE' });

    facade.resolveImportReview.mockRejectedValueOnce(
      new UnprocessableEntityException('sigue en revisión'),
    );
    await expect(
      resolve.handler?.(CONTEXT, {
        importId: IMPORT_REVIEW_ID,
        action: 'DISCARD',
        reason: 'No corresponde',
      }),
    ).rejects.toMatchObject({ code: 'IMPORT_REVIEW_NOT_RESOLVABLE' });
  });

  it('un import ya resuelto no se lee como pendiente', async () => {
    const { provider, facade } = createProvider();
    facade.getImportReview.mockRejectedValue(
      new ConflictException('ya no está en revisión'),
    );

    await expect(
      previewOf(provider, 'finance_import_review_resolve')(CONTEXT, {
        importId: IMPORT_REVIEW_ID,
        action: 'DISCARD',
        reason: 'No corresponde',
      }),
    ).rejects.toMatchObject({ code: 'IMPORT_REVIEW_NOT_RESOLVABLE' });
    expect(fakeImportReview().id).toBe(IMPORT_REVIEW_ID);
  });
});
