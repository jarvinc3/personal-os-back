import { ConflictException, NotFoundException } from '@nestjs/common';
import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  ACCOUNT_ID,
  CARD_ID,
  STATEMENT_IMPORT_ID,
  STATEMENT_LINE_ID,
  TRANSACTION_ID,
  UNKNOWN_ID,
  asFacade,
  createFakeFacade,
  fakeCardStatement,
  fakeStatementImport,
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

function withLineDecision(
  decision: 'MATCH' | 'CREATE' | 'IGNORE',
  transactionId: string | null,
) {
  return fakeStatementImport({
    lines: [
      {
        ...(fakeStatementImport().lines as Record<string, unknown>[])[0],
        decision,
        transactionId,
      },
      ...(fakeStatementImport().lines as Record<string, unknown>[]).slice(1),
    ],
  });
}

describe('herramientas de importaciones de estado de cuenta', () => {
  it('lee una importación con sus líneas acotadas', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_statement_import_get',
      { importId: STATEMENT_IMPORT_ID },
    )) as Record<string, unknown>;

    expect(facade.getStatementImport).toHaveBeenCalledWith(
      'user-1',
      STATEMENT_IMPORT_ID,
    );
    expect(output).toMatchObject({
      importId: STATEMENT_IMPORT_ID,
      status: 'READY',
      lineCount: 2,
      hasMoreLines: false,
      target: { name: 'Visa Oro' },
    });
    expect((output.lines as Record<string, unknown>[])[0]).toMatchObject({
      lineId: STATEMENT_LINE_ID,
      decision: 'CREATE',
    });
  });

  it('responde no encontrado cuando la importación es ajena', async () => {
    const { provider, facade } = createProvider();
    facade.getStatementImport.mockRejectedValue(
      new NotFoundException('Importación no encontrada'),
    );

    await expect(
      provider.execute(CONTEXT, 'finance_statement_import_get', {
        importId: STATEMENT_IMPORT_ID,
      }),
    ).rejects.toMatchObject({ code: 'STATEMENT_IMPORT_NOT_FOUND' });
  });

  it('rechaza subir PDF desde el chat y pide hacerlo desde la web', async () => {
    const { provider, facade } = createProvider();
    const cardUpload = definitionOf(provider, 'finance_card_statement_import');
    const accountUpload = definitionOf(
      provider,
      'finance_account_statement_import',
    );

    await expect(
      cardUpload.handler?.(CONTEXT, { cardId: CARD_ID }),
    ).rejects.toMatchObject({ code: 'STATEMENT_IMPORT_REQUIRES_WEB_UPLOAD' });
    await expect(
      accountUpload.handler?.(CONTEXT, { accountId: ACCOUNT_ID }),
    ).rejects.toMatchObject({ code: 'STATEMENT_IMPORT_REQUIRES_WEB_UPLOAD' });
    expect(facade).not.toHaveProperty('createStatementImportFromUpload');
    expect(cardUpload.description).toContain('desde la web');
  });

  it('responde no encontrado si la tarjeta o cuenta de la subida es ajena', async () => {
    const { provider } = createProvider();

    await expect(
      definitionOf(provider, 'finance_card_statement_import').handler?.(
        CONTEXT,
        { cardId: UNKNOWN_ID },
      ),
    ).rejects.toMatchObject({ code: 'ACCOUNT_OR_CARD_NOT_FOUND' });
    await expect(
      definitionOf(provider, 'finance_account_statement_import').handler?.(
        CONTEXT,
        { accountId: UNKNOWN_ID },
      ),
    ).rejects.toMatchObject({ code: 'ACCOUNT_OR_CARD_NOT_FOUND' });
  });

  it('cambia la decisión de una línea, muestra su vista previa y la deshace', async () => {
    const { provider, facade } = createProvider();
    const definition = definitionOf(
      provider,
      'finance_statement_import_line_update',
    );
    facade.updateStatementImportLine.mockResolvedValue(
      withLineDecision('MATCH', TRANSACTION_ID),
    );

    const preview = await previewOf(
      provider,
      'finance_statement_import_line_update',
    )(CONTEXT, {
      importId: STATEMENT_IMPORT_ID,
      lineId: STATEMENT_LINE_ID,
      decision: 'MATCH',
      transactionId: TRANSACTION_ID,
    });
    expect(preview.summary).toContain('CREATE');
    expect(preview.summary).toContain('MATCH');
    expect(preview.total).toBe(1);

    const applied = (await definition.handler?.(CONTEXT, {
      importId: STATEMENT_IMPORT_ID,
      lineId: STATEMENT_LINE_ID,
      decision: 'MATCH',
      transactionId: TRANSACTION_ID,
    })) as Record<string, unknown>;
    expect(facade.updateStatementImportLine).toHaveBeenCalledWith('user-1', {
      importId: STATEMENT_IMPORT_ID,
      lineId: STATEMENT_LINE_ID,
      decision: 'MATCH',
      transactionId: TRANSACTION_ID,
    });
    expect(applied).toMatchObject({
      decision: 'MATCH',
      previousDecision: 'CREATE',
      previousTransactionId: null,
    });

    const undoInput = {
      payload: {
        importId: STATEMENT_IMPORT_ID,
        lineId: STATEMENT_LINE_ID,
      },
      appliedResult: applied,
      executedAt: new Date(),
    };
    facade.getStatementImport.mockResolvedValue(
      withLineDecision('MATCH', TRANSACTION_ID),
    );
    await expect(
      definition.undoCheck?.(CONTEXT, undoInput),
    ).resolves.toBeNull();
    await definition.undo?.(CONTEXT, undoInput);
    expect(facade.updateStatementImportLine).toHaveBeenLastCalledWith(
      'user-1',
      {
        importId: STATEMENT_IMPORT_ID,
        lineId: STATEMENT_LINE_ID,
        decision: 'CREATE',
        transactionId: null,
      },
    );

    facade.getStatementImport.mockResolvedValue(
      withLineDecision('IGNORE', null),
    );
    await expect(definition.undoCheck?.(CONTEXT, undoInput)).resolves.toBe(
      'UNDO_TARGET_CHANGED',
    );
    facade.getStatementImport.mockRejectedValue(new NotFoundException());
    await expect(definition.undoCheck?.(CONTEXT, undoInput)).resolves.toBe(
      'UNDO_TARGET_MISSING',
    );
  });

  it('no enlaza una línea con un movimiento ajeno', async () => {
    const { provider, facade } = createProvider();
    facade.getTransaction.mockRejectedValue(new NotFoundException());

    await expect(
      definitionOf(provider, 'finance_statement_import_line_update').handler?.(
        CONTEXT,
        {
          importId: STATEMENT_IMPORT_ID,
          lineId: STATEMENT_LINE_ID,
          decision: 'MATCH',
          transactionId: UNKNOWN_ID,
        },
      ),
    ).rejects.toMatchObject({ code: 'TRANSACTION_NOT_FOUND' });
    expect(facade.updateStatementImportLine).not.toHaveBeenCalled();
  });

  it('descarta una importación con aviso irreversible y vista previa de sus líneas', async () => {
    const { provider, facade } = createProvider();

    const preview = await previewOf(
      provider,
      'finance_statement_import_discard',
    )(CONTEXT, { importId: STATEMENT_IMPORT_ID });
    expect(preview.summary).toContain('2 líneas');
    expect(preview.total).toBe(2);
    expect(preview.warnings[0]).toContain('no se puede deshacer');

    await expect(
      definitionOf(provider, 'finance_statement_import_discard').handler?.(
        CONTEXT,
        { importId: STATEMENT_IMPORT_ID },
      ),
    ).resolves.toMatchObject({ discarded: true });
    expect(facade.discardStatementImport).toHaveBeenCalledWith(
      'user-1',
      STATEMENT_IMPORT_ID,
    );

    facade.getStatementImport.mockResolvedValue(
      fakeStatementImport({ status: 'APPLIED' }),
    );
    await expect(
      definitionOf(provider, 'finance_statement_import_discard').handler?.(
        CONTEXT,
        { importId: STATEMENT_IMPORT_ID },
      ),
    ).rejects.toMatchObject({ code: 'STATEMENT_IMPORT_NOT_APPLICABLE' });
  });

  it('traduce el conflicto al descartar una importación ya aplicada', async () => {
    const { provider, facade } = createProvider();
    facade.discardStatementImport.mockRejectedValue(
      new ConflictException('ya aplicada'),
    );

    await expect(
      definitionOf(provider, 'finance_statement_import_discard').handler?.(
        CONTEXT,
        { importId: STATEMENT_IMPORT_ID },
      ),
    ).rejects.toMatchObject({ code: 'STATEMENT_IMPORT_NOT_APPLICABLE' });
  });

  it('edita un estado de cuenta con sus importes como números y vista previa', async () => {
    const { provider, facade } = createProvider();
    const preview = await previewOf(provider, 'finance_card_statement_update')(
      CONTEXT,
      {
        cardId: CARD_ID,
        statementId: 'statement-1',
        minimumPayment: '3000.00',
        dueDate: '2027-02-05',
      },
    );
    expect(preview.summary).toContain('Pago mínimo');
    expect(preview.summary).toContain('Vencimiento');
    expect(preview.warnings).toEqual([]);

    const output = (await definitionOf(
      provider,
      'finance_card_statement_update',
    ).handler?.(CONTEXT, {
      cardId: CARD_ID,
      statementId: 'statement-1',
      minimumPayment: '3000.00',
      dueDate: '2027-02-05',
    })) as Record<string, unknown>;
    expect(facade.updateCardStatement).toHaveBeenCalledWith('user-1', {
      cardId: CARD_ID,
      statementId: 'statement-1',
      dto: { minimumPayment: 3000, dueDate: '2027-02-05' },
    });
    expect(output).toMatchObject({
      cardId: CARD_ID,
      statementId: 'statement-1',
      changed: ['minimumPayment', 'dueDate'],
      previous: {
        minimumPayment: '2500.00',
        closingBalance: '25000.00',
        dueDate: '2027-01-05',
      },
    });
  });

  it('responde no encontrado si el estado de cuenta o la tarjeta son ajenos', async () => {
    const { provider, facade } = createProvider();
    facade.getCardStatement.mockRejectedValue(new NotFoundException());

    await expect(
      definitionOf(provider, 'finance_card_statement_update').handler?.(
        CONTEXT,
        {
          cardId: CARD_ID,
          statementId: 'statement-1',
          minimumPayment: '3000.00',
        },
      ),
    ).rejects.toMatchObject({ code: 'CARD_STATEMENT_NOT_FOUND' });

    await expect(
      definitionOf(provider, 'finance_card_statement_update').handler?.(
        CONTEXT,
        {
          cardId: UNKNOWN_ID,
          statementId: 'statement-1',
          minimumPayment: '3000.00',
        },
      ),
    ).rejects.toMatchObject({ code: 'ACCOUNT_OR_CARD_NOT_FOUND' });
  });

  it('rechaza una edición de estado de cuenta sin campos', async () => {
    const { provider } = createProvider();
    await expect(
      definitionOf(provider, 'finance_card_statement_update').handler?.(
        CONTEXT,
        { cardId: CARD_ID, statementId: 'statement-1' },
      ),
    ).rejects.toThrow();
    expect(fakeCardStatement().id).toBe('statement-1');
  });
});
