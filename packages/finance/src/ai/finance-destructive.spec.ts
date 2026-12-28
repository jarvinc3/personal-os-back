import { ConflictException, NotFoundException } from '@nestjs/common';
import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  ACCOUNT_ID,
  CARD_ID,
  INSTITUTION_UUID,
  LOAN_ID,
  MERCHANT_ID,
  OTHER_MERCHANT_ID,
  RECEIVABLE_ID,
  STATEMENT_IMPORT_ID,
  SUBSCRIPTION_ID,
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

function undoOf(provider: FinanceAiCapabilities, capabilityId: string) {
  const definition = definitionOf(provider, capabilityId);
  if (!definition.undo || !definition.undoCheck) {
    throw new Error(`${capabilityId} no declara deshacer`);
  }
  return { undo: definition.undo, undoCheck: definition.undoCheck };
}

function previewOf(provider: FinanceAiCapabilities, capabilityId: string) {
  const preview = definitionOf(provider, capabilityId).preview;
  if (!preview) {
    throw new Error(`${capabilityId} no declara vista previa`);
  }
  return preview;
}

describe('acciones masivas o destructivas del agente', () => {
  it('declara el lote 5 siempre con confirmación y sin preferencia del dueño', () => {
    const { provider } = createProvider();
    const writes = [
      'finance_account_delete',
      'finance_card_delete',
      'finance_institution_delete',
      'finance_loan_delete',
      'finance_transaction_delete',
      'finance_recycle_bin_restore',
      'finance_transaction_reverse',
      'finance_transfer_reverse',
      'finance_transaction_merge',
      'finance_transaction_unlink',
      'finance_statement_import_apply',
      'finance_merchant_merge',
      'finance_subscription_cancel',
      'finance_receivable_write_off',
      'finance_reconciliation_apply',
    ];

    for (const capabilityId of writes) {
      const definition = definitionOf(provider, capabilityId);
      expect({
        capabilityId,
        effect: definition.effect,
        confirmation: definition.confirmation,
        hasPreview: typeof definition.preview === 'function',
      }).toEqual({
        capabilityId,
        effect: 'WRITE',
        confirmation: 'ALWAYS',
        hasPreview: true,
      });
    }
  });

  it('borra la cuenta con lo que se lleva y la deshace restaurándola', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_account_delete');
    if (!definition.handler) {
      throw new Error('La capacidad no declara manejador');
    }

    const preview = await previewOf(provider, 'finance_account_delete')(
      CONTEXT,
      { accountId: ACCOUNT_ID },
    );
    expect(preview.summary).toBe(
      'Se borra Ahorro con 2 tarjetas y 142 movimientos; todo queda en la papelera',
    );
    expect(preview.total).toBe(145);
    expect(preview.examples).toHaveLength(3);
    expect(preview.warnings[0]).toContain('papelera');

    const applied = await definition.handler(CONTEXT, {
      accountId: ACCOUNT_ID,
    });
    expect(applied).toMatchObject({ kind: 'account', id: ACCOUNT_ID });
    expect(facade.deleteEntity).toHaveBeenCalledWith('user-1', {
      kind: 'account',
      id: ACCOUNT_ID,
    });

    const { undo, undoCheck } = undoOf(provider, 'finance_account_delete');
    expect(
      await undoCheck(CONTEXT, {
        payload: { accountId: ACCOUNT_ID },
        appliedResult: null,
        executedAt: new Date(),
      }),
    ).toBeNull();
    await undo(CONTEXT, {
      payload: { accountId: ACCOUNT_ID },
      appliedResult: null,
      executedAt: new Date(),
    });
    expect(facade.restoreEntity).toHaveBeenCalledWith('user-1', {
      kind: 'account',
      id: ACCOUNT_ID,
    });
  });

  it('propaga el bloqueo de metas con dinero al borrar cuenta o institución', async () => {
    const { provider, facade } = createProvider();
    const conflict = () =>
      new ConflictException({
        code: 'ACCOUNT_HAS_GOAL_MONEY',
        message:
          'La cuenta tiene dinero apartado en una meta de ahorro. Retíralo antes de archivarla o eliminarla.',
      });
    facade.deleteEntity
      .mockRejectedValueOnce(conflict())
      .mockRejectedValueOnce(conflict());

    await expect(
      definitionOf(provider, 'finance_account_delete').handler?.(CONTEXT, {
        accountId: ACCOUNT_ID,
      }),
    ).rejects.toMatchObject({
      response: { code: 'ACCOUNT_HAS_GOAL_MONEY' },
    });
    await expect(
      definitionOf(provider, 'finance_institution_delete').handler?.(CONTEXT, {
        institutionId: INSTITUTION_UUID,
      }),
    ).rejects.toMatchObject({
      response: { code: 'ACCOUNT_HAS_GOAL_MONEY' },
    });
    expect(facade.deleteEntity).toHaveBeenNthCalledWith(1, 'user-1', {
      kind: 'account',
      id: ACCOUNT_ID,
    });
    expect(facade.deleteEntity).toHaveBeenNthCalledWith(2, 'user-1', {
      kind: 'institution',
      id: INSTITUTION_UUID,
    });
  });

  it('no propone borrar una entidad ajena o inexistente', async () => {
    const { provider, facade } = createProvider();
    facade.describeDeletion.mockResolvedValue(null);

    await expect(
      previewOf(provider, 'finance_account_delete')(CONTEXT, {
        accountId: UNKNOWN_ID,
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_OR_CARD_NOT_FOUND' });
  });

  it('una entidad que ya no está en la papelera no se restaura al deshacer', async () => {
    const { provider, facade } = createProvider();
    facade.pendingDeletions.mockResolvedValue(new Map());
    const { undoCheck } = undoOf(provider, 'finance_transaction_delete');

    await expect(
      undoCheck(CONTEXT, {
        payload: { transactionId: TRANSACTION_ID },
        appliedResult: null,
        executedAt: new Date(),
      }),
    ).resolves.toBe('UNDO_TARGET_MISSING');
  });

  it('no borra una pata de transferencia, que se borra con su transferencia', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockResolvedValue(
      fakeTransaction({ transferGroupId: 'group-1' }),
    );

    await expect(
      previewOf(provider, 'finance_transaction_delete')(CONTEXT, {
        transactionId: TRANSACTION_ID,
      }),
    ).rejects.toMatchObject({ code: 'TRANSACTION_NOT_DELETABLE' });
    await expect(
      definitionOf(provider, 'finance_transaction_delete').handler?.(CONTEXT, {
        transactionId: TRANSACTION_ID,
      }),
    ).rejects.toMatchObject({ code: 'TRANSACTION_NOT_DELETABLE' });
    expect(facade.deleteEntity).not.toHaveBeenCalled();
  });

  it('lista la papelera y restaura un borrado con su etiqueta', async () => {
    const { provider, facade } = createProvider();
    const list = definitionOf(provider, 'finance_recycle_bin_list');

    const page = await list.handler?.(CONTEXT, {});
    expect(page).toMatchObject({
      deleted: [{ type: 'account', id: ACCOUNT_ID, label: 'Ahorro' }],
      hasMore: false,
    });

    const restore = definitionOf(provider, 'finance_recycle_bin_restore');
    const preview = await previewOf(provider, 'finance_recycle_bin_restore')(
      CONTEXT,
      { kind: 'account', id: ACCOUNT_ID },
    );
    expect(preview.summary).toBe(
      'Se restaura la cuenta Ahorro desde la papelera',
    );
    expect(
      await restore.handler?.(CONTEXT, { kind: 'account', id: ACCOUNT_ID }),
    ).toMatchObject({ restored: true, label: 'Ahorro' });
    expect(facade.restoreEntity).toHaveBeenCalledWith('user-1', {
      kind: 'account',
      id: ACCOUNT_ID,
    });
  });

  it('rechaza restaurar algo que no está en la papelera', async () => {
    const { provider, facade } = createProvider();
    facade.getRecycleBin.mockResolvedValue({
      archived: [],
      items: [],
      nextCursor: null,
      hasMore: false,
    });

    await expect(
      previewOf(provider, 'finance_recycle_bin_restore')(CONTEXT, {
        kind: 'account',
        id: ACCOUNT_ID,
      }),
    ).rejects.toMatchObject({ code: 'DELETION_TARGET_NOT_IN_TRASH' });
  });

  it('revierte un movimiento confirmado y rechaza una pata de transferencia', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_transaction_reverse');

    const preview = await previewOf(provider, 'finance_transaction_reverse')(
      CONTEXT,
      { transactionId: TRANSACTION_ID },
    );
    expect(preview.summary).toContain('Se revierte Súper');
    expect(preview.warnings[0]).toContain('no se puede deshacer');
    await definition.handler?.(CONTEXT, { transactionId: TRANSACTION_ID });
    expect(facade.reverseTransaction).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );

    facade.getTransaction.mockResolvedValue(
      fakeTransaction({ transferGroupId: 'group-1' }),
    );
    await expect(
      previewOf(provider, 'finance_transaction_reverse')(CONTEXT, {
        transactionId: TRANSACTION_ID,
      }),
    ).rejects.toMatchObject({ code: 'TRANSACTION_NOT_REVERSIBLE' });
  });

  it('revierte las dos patas de una transferencia', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockResolvedValue(
      fakeTransaction({
        transferGroupId: 'group-1',
        transferToAccountName: 'Corriente',
      }),
    );

    const preview = await previewOf(provider, 'finance_transfer_reverse')(
      CONTEXT,
      { transactionId: TRANSACTION_ID },
    );
    expect(preview.total).toBe(2);
    expect(preview.summary).toContain('de Ahorro a Corriente');

    await definitionOf(provider, 'finance_transfer_reverse').handler?.(
      CONTEXT,
      {
        transactionId: TRANSACTION_ID,
      },
    );
    expect(facade.reverseTransfer).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );
  });

  it('une un duplicado con el movimiento que queda y rechaza unirlo a sí mismo', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_transaction_merge');

    await definition.handler?.(CONTEXT, {
      transactionId: TRANSACTION_ID,
      intoId: CARD_ID,
    });
    expect(facade.mergeTransaction).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
      CARD_ID,
    );

    expect(() =>
      definition.validateInput({
        transactionId: TRANSACTION_ID,
        intoId: TRANSACTION_ID,
      }),
    ).toThrow();
  });

  it('desvincula el movimiento sin ofrecer deshacer propio', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockResolvedValue(
      fakeTransaction({
        planningLink: {
          kind: 'LOAN_INSTALLMENT',
          targetId: LOAN_ID,
          label: 'Cuota 6: Banco Uno',
        },
      }),
    );

    const definition = definitionOf(provider, 'finance_transaction_unlink');
    expect({
      reversibility: definition.reversibility,
      undoOffered: definition.undoOffered,
      undoable: Boolean(definition.undo),
    }).toEqual({
      reversibility: 'REVERSIBLE',
      undoOffered: false,
      undoable: false,
    });

    const preview = await previewOf(provider, 'finance_transaction_unlink')(
      CONTEXT,
      { transactionId: TRANSACTION_ID },
    );
    expect(preview.summary).toContain('Cuota 6: Banco Uno');
    await definition.handler?.(CONTEXT, { transactionId: TRANSACTION_ID });
    expect(facade.unlinkTransaction).toHaveBeenCalledWith(
      'user-1',
      TRANSACTION_ID,
    );
  });

  it('aplica un estado de cuenta y rechaza el que ya no está listo', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_statement_import_apply');

    const preview = await previewOf(provider, 'finance_statement_import_apply')(
      CONTEXT,
      { importId: STATEMENT_IMPORT_ID },
    );
    expect(preview.summary).toContain(
      '1 movimientos del estado de cuenta de Visa Oro',
    );
    expect(preview.total).toBe(1);

    const applied = await definition.handler?.(CONTEXT, {
      importId: STATEMENT_IMPORT_ID,
    });
    expect(applied).toMatchObject({ created: 1, matched: 1, adjust: false });
    expect(facade.applyStatementImport).toHaveBeenCalledWith(
      'user-1',
      STATEMENT_IMPORT_ID,
      { adjust: false },
    );

    facade.getStatementImport.mockResolvedValue({
      id: STATEMENT_IMPORT_ID,
      status: 'APPLIED',
      lines: [],
      difference: null,
      target: { name: 'Visa Oro', currency: 'DOP' },
    });
    await expect(
      previewOf(provider, 'finance_statement_import_apply')(CONTEXT, {
        importId: STATEMENT_IMPORT_ID,
      }),
    ).rejects.toMatchObject({ code: 'STATEMENT_IMPORT_NOT_APPLICABLE' });
  });

  it('fusiona comercios mostrando cuántos movimientos pasan', async () => {
    const { provider, facade } = createProvider();

    const preview = await previewOf(provider, 'finance_merchant_merge')(
      CONTEXT,
      {
        merchantId: MERCHANT_ID,
        targetId: OTHER_MERCHANT_ID,
      },
    );
    expect(preview.summary).toBe(
      'Se fusiona Super Nacional con Super Nacional SA: 12 movimientos pasan al comercio que queda',
    );
    expect(preview.total).toBe(14);

    await definitionOf(provider, 'finance_merchant_merge').handler?.(CONTEXT, {
      merchantId: MERCHANT_ID,
      targetId: OTHER_MERCHANT_ID,
    });
    expect(facade.mergeMerchants).toHaveBeenCalledWith(
      'user-1',
      MERCHANT_ID,
      OTHER_MERCHANT_ID,
    );
  });

  it('cancela una suscripción y la marca irreversible', async () => {
    const { provider, facade } = createProvider();

    const preview = await previewOf(provider, 'finance_subscription_cancel')(
      CONTEXT,
      { subscriptionId: SUBSCRIPTION_ID },
    );
    expect(preview.summary).toContain('Se cancela la suscripción Netflix');

    await definitionOf(provider, 'finance_subscription_cancel').handler?.(
      CONTEXT,
      { subscriptionId: SUBSCRIPTION_ID },
    );
    expect(facade.cancelSubscription).toHaveBeenCalledWith(
      'user-1',
      SUBSCRIPTION_ID,
    );
  });

  it('castiga un cobro con lo que queda por cobrar y sin pasarse', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(provider, 'finance_receivable_write_off');

    const preview = await previewOf(provider, 'finance_receivable_write_off')(
      CONTEXT,
      { receivableId: RECEIVABLE_ID },
    );
    expect(preview.summary).toContain('por DOP 1,000.00');

    await definition.handler?.(CONTEXT, { receivableId: RECEIVABLE_ID });
    expect(facade.writeOffReceivable).toHaveBeenCalledWith(
      'user-1',
      RECEIVABLE_ID,
      { amount: 1000 },
    );

    await expect(
      previewOf(provider, 'finance_receivable_write_off')(CONTEXT, {
        receivableId: RECEIVABLE_ID,
        amount: '5000.00',
      }),
    ).rejects.toMatchObject({ code: 'RECEIVABLE_WRITE_OFF_INVALID' });
  });

  it('concilia un producto con los ajustes que suman la diferencia', async () => {
    const { provider, facade } = createProvider();
    facade.previewReconciliation.mockResolvedValue({
      accountId: ACCOUNT_ID,
      cardId: null,
      currency: 'DOP',
      name: 'Ahorro',
      appBalance: '1000.00',
      realBalance: '1200.00',
      difference: '-200.00',
      suggestedAdjustments: [{ kind: 'COMISION', amount: '-200.00' }],
    });

    const read = await definitionOf(
      provider,
      'finance_reconciliation_preview',
    ).handler?.(CONTEXT, { accountId: ACCOUNT_ID, realBalance: '1200.00' });
    expect(read).toMatchObject({ difference: '-200.00', name: 'Ahorro' });

    const applyPreview = await previewOf(
      provider,
      'finance_reconciliation_apply',
    )(CONTEXT, {
      accountId: ACCOUNT_ID,
      realBalance: '1200.00',
      adjustments: [{ kind: 'COMISION', amount: '-200.00' }],
    });
    expect(applyPreview.summary).toContain('Se concilia Ahorro');
    expect(applyPreview.total).toBe(2);

    await definitionOf(provider, 'finance_reconciliation_apply').handler?.(
      CONTEXT,
      {
        accountId: ACCOUNT_ID,
        realBalance: '1200.00',
        adjustments: [{ kind: 'COMISION', amount: '-200.00' }],
      },
    );
    expect(facade.createReconciliation).toHaveBeenCalledWith('user-1', {
      accountId: ACCOUNT_ID,
      realBalance: 1200,
      adjustments: [{ kind: 'COMISION', amount: -200 }],
    });
  });

  it('responde el mismo rechazo para una cuenta ajena que para una inexistente', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockRejectedValue(
      new NotFoundException('Transacción no encontrada'),
    );

    await expect(
      previewOf(provider, 'finance_transaction_reverse')(CONTEXT, {
        transactionId: TRANSACTION_ID,
      }),
    ).rejects.toMatchObject({ code: 'TRANSACTION_NOT_FOUND' });
  });
});
