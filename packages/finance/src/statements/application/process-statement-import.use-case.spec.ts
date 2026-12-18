import { STATEMENT_IMPORT_ERROR } from '../domain/statement-import-errors';
import type {
  ExtractedStatementHeader,
  ExtractedStatementLine,
  StatementExtractionResult,
} from './ports/statement-extractor.port';
import {
  StatementPasswordError,
  type StatementPdfTextPort,
} from './ports/statement-pdf.port';
import { ProcessStatementImportUseCase } from './process-statement-import.use-case';

const utc = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day));

const endOfUtcDay = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));

function context(overrides: Record<string, unknown> = {}) {
  return {
    id: 'import-1',
    userId: 'user-1',
    cardId: 'card-1',
    accountId: null,
    parsed: {},
    card: {
      id: 'card-1',
      name: 'Visa 6506',
      balances: [{ currency: 'DOP' }],
    },
    account: null,
    lines: [],
    ...overrides,
  };
}

const statementResult: StatementExtractionResult = {
  ok: true,
  provider: 'test',
  model: 'test',
  statement: {
    header: {
      currency: 'DOP',
      periodStart: '2026-09-01',
      periodEnd: '2026-09-30',
      cutoffDate: null,
      previousBalance: 145320.55,
      closingBalance: 203169.25,
      minimumPayment: null,
      dueDate: null,
    },
    lines: [
      {
        date: '2026-09-02',
        description: 'SUPERMERCADO NACIONAL SRL',
        amount: 4512.3,
        currency: 'DOP',
        type: 'DEBIT',
        reference: 'REF-992001',
        categoryNameHint: 'Alimentación',
      },
      {
        date: '2026-09-05',
        description: 'PAGO NOMINA SEPTIEMBRE',
        amount: 85000,
        currency: 'DOP',
        type: 'CREDIT',
        reference: null,
        categoryNameHint: 'Nómina',
      },
    ],
  },
};

function extraction(
  header: Partial<ExtractedStatementHeader>,
  lines: readonly ExtractedStatementLine[],
): StatementExtractionResult {
  return {
    ok: true,
    provider: 'test',
    model: 'test',
    statement: {
      header: {
        currency: 'DOP',
        periodStart: null,
        periodEnd: null,
        cutoffDate: null,
        previousBalance: null,
        closingBalance: null,
        minimumPayment: null,
        dueDate: null,
        ...header,
      },
      lines: [...lines],
    },
  };
}

function line(
  date: string,
  overrides: Partial<ExtractedStatementLine> = {},
): ExtractedStatementLine {
  return {
    date,
    description: 'Compra',
    amount: 100,
    currency: 'DOP',
    type: 'DEBIT',
    reference: null,
    categoryNameHint: null,
    ...overrides,
  };
}

function accountContext() {
  return {
    cardId: null,
    card: null,
    accountId: 'account-1',
    account: { id: 'account-1', name: 'Ahorros', currency: 'DOP' },
  };
}

function lastUpdate(repo: { updateResult: { mock: { calls: unknown[][] } } }) {
  const calls = repo.updateResult.mock.calls;
  return calls[calls.length - 1][0] as {
    parsed: {
      period: { from: string; to: string } | null;
      header: Record<string, unknown>;
    };
  };
}

function executeImport(useCase: ProcessStatementImportUseCase) {
  return useCase.execute({
    userId: 'user-1',
    importId: 'import-1',
    bytes: new Uint8Array([1]),
  });
}

function setup(
  options: {
    extraction?: StatementExtractionResult;
    text?: string;
    textError?: Error;
    movements?: unknown[];
    categories?: unknown[];
    context?: Record<string, unknown>;
    priorImports?: Array<{
      cardId?: string | null;
      accountId?: string | null;
      parsed: unknown;
    }>;
  } = {},
) {
  const repo = {
    findImportContext: jest.fn<Promise<unknown>, []>(() =>
      Promise.resolve(context(options.context)),
    ),
    listCategories: jest.fn(() =>
      Promise.resolve(
        options.categories ?? [
          { id: 'cat-food', name: 'Alimentación', type: 'EXPENSE' },
          { id: 'cat-payroll', name: 'Nómina', type: 'INCOME' },
        ],
      ),
    ),
    findMovementsForMatching: jest.fn(() =>
      Promise.resolve(options.movements ?? []),
    ),
    findPriorStatementImports: jest.fn(
      (input: { cardId: string | null; accountId: string | null }) =>
        Promise.resolve(
          (options.priorImports ?? [])
            .filter((prior) =>
              input.cardId !== null
                ? prior.cardId === input.cardId
                : prior.accountId === input.accountId,
            )
            .map((prior) => ({ parsed: prior.parsed })),
        ),
    ),
    replaceLines: jest.fn<void, [string, Array<Record<string, unknown>>]>(),
    updateResult: jest.fn<void, [unknown]>(),
  };
  const pdfText: StatementPdfTextPort = {
    extractText: jest.fn(() =>
      options.textError
        ? Promise.reject(options.textError)
        : Promise.resolve(options.text ?? 'statement text'),
    ),
    assertReadable: jest.fn(() => Promise.resolve()),
  };
  const extractor = {
    extract: jest.fn(() =>
      Promise.resolve(options.extraction ?? statementResult),
    ),
  };
  const useCase = new ProcessStatementImportUseCase(
    repo as never,
    pdfText,
    extractor,
  );
  return { repo, extractor, useCase };
}

describe('ProcessStatementImportUseCase', () => {
  it('stores the header, the lines and their reconciliation', async () => {
    const { repo, useCase } = setup({
      movements: [
        {
          id: 'mov-1',
          transactionDate: utc(2026, 9, 2),
          description: 'Supermercado Nacional',
          merchant: null,
          amount: 4512.3,
          currency: 'DOP',
          type: 'DEBIT',
          legRole: null,
          externalReference: null,
        },
        {
          id: 'mov-extra',
          transactionDate: utc(2026, 9, 12),
          description: 'UBER TRIP',
          merchant: null,
          amount: 420,
          currency: 'DOP',
          type: 'DEBIT',
          legRole: null,
          externalReference: null,
        },
      ],
    });

    await useCase.execute({
      userId: 'user-1',
      importId: 'import-1',
      bytes: new Uint8Array([1]),
    });

    const [, lines] = repo.replaceLines.mock.calls[0];
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({
      description: 'SUPERMERCADO NACIONAL SRL',
      decision: 'MATCH',
      transactionId: 'mov-1',
      categoryId: 'cat-food',
    });
    expect(lines[1]).toMatchObject({
      description: 'PAGO NOMINA SEPTIEMBRE',
      decision: 'CREATE',
      transactionId: null,
      categoryId: 'cat-payroll',
    });

    const [update] = repo.updateResult.mock.calls[0] as [
      { status: string; parsed: Record<string, unknown> },
    ];
    expect(update.status).toBe('READY');
    expect(update.parsed).toMatchObject({
      header: {
        closingBalance: 203169.25,
        previousBalance: 145320.55,
        currency: 'DOP',
      },
      counts: { lines: 2, matched: 1, missing: 1, extra: 1 },
    });
    expect(update.parsed.extra).toHaveLength(1);
  });

  it('keeps a suggested category only when the direction matches', async () => {
    const { repo, useCase } = setup({
      categories: [{ id: 'cat-food', name: 'Alimentación', type: 'INCOME' }],
    });

    await useCase.execute({
      userId: 'user-1',
      importId: 'import-1',
      bytes: new Uint8Array([1]),
    });

    const [, lines] = repo.replaceLines.mock.calls[0];
    expect(lines[0].categoryId).toBeNull();
  });

  it('fails with STATEMENT_PASSWORD_REQUIRED when the PDF is locked', async () => {
    const { repo, useCase } = setup({
      textError: new StatementPasswordError('locked'),
    });

    await useCase.execute({
      userId: 'user-1',
      importId: 'import-1',
      bytes: new Uint8Array([1]),
    });

    expect(repo.updateResult).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'FAILED',
        error: STATEMENT_IMPORT_ERROR.PASSWORD_REQUIRED,
      }),
    );
  });

  it('fails with STATEMENT_PARSE_FAILED when the model cannot read the text', async () => {
    const { repo, useCase } = setup({
      extraction: { ok: false, reason: 'no json', retryable: true },
    });

    await useCase.execute({
      userId: 'user-1',
      importId: 'import-1',
      bytes: new Uint8Array([1]),
    });

    expect(repo.updateResult).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'FAILED',
        error: STATEMENT_IMPORT_ERROR.PARSE_FAILED,
      }),
    );
  });

  it('fails when the PDF has no extractable text', async () => {
    const { repo, useCase } = setup({ text: '   ' });

    await useCase.execute({
      userId: 'user-1',
      importId: 'import-1',
      bytes: new Uint8Array([1]),
    });

    expect(repo.updateResult).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'FAILED',
        error: STATEMENT_IMPORT_ERROR.PARSE_FAILED,
      }),
    );
  });

  it('does nothing when the import was deleted meanwhile', async () => {
    const { repo, useCase } = setup();
    repo.findImportContext.mockResolvedValue(null);

    await executeImport(useCase);

    expect(repo.replaceLines).not.toHaveBeenCalled();
  });

  it('uses the cutoff date and the first line without an explicit range or prior statement', async () => {
    const { repo, useCase } = setup({
      context: accountContext(),
      extraction: extraction(
        { cutoffDate: '2026-09-30', dueDate: '2026-10-15' },
        [line('2026-09-05'), line('2026-09-20')],
      ),
    });

    await executeImport(useCase);

    expect(repo.findMovementsForMatching).toHaveBeenCalledWith(
      expect.objectContaining({
        cardId: null,
        accountId: 'account-1',
        from: utc(2026, 9, 5),
        to: endOfUtcDay(2026, 9, 30),
      }),
    );
    expect(lastUpdate(repo).parsed.period).toEqual({
      from: utc(2026, 9, 5).toISOString(),
      to: '2026-09-30T23:59:59.999Z',
    });
  });

  it('starts after the prior statement end for the same account', async () => {
    const { repo, useCase } = setup({
      context: accountContext(),
      priorImports: [
        {
          accountId: 'account-1',
          parsed: { period: null, header: { cutoffDate: '2026-07-31' } },
        },
        {
          accountId: 'account-1',
          parsed: { period: { to: '2026-08-31T23:59:59.999Z' } },
        },
        {
          accountId: 'account-1',
          parsed: { period: { to: '2026-09-30T23:59:59.999Z' } },
        },
      ],
      extraction: extraction({ cutoffDate: '2026-09-30' }, [
        line('2026-09-10'),
      ]),
    });

    await executeImport(useCase);

    expect(repo.findPriorStatementImports).toHaveBeenCalledWith({
      userId: 'user-1',
      importId: 'import-1',
      cardId: null,
      accountId: 'account-1',
    });
    expect(lastUpdate(repo).parsed.period).toEqual({
      from: '2026-09-01T00:00:00.000Z',
      to: '2026-09-30T23:59:59.999Z',
    });
  });

  it('ignores prior statements from another card or account', async () => {
    const { repo, useCase } = setup({
      priorImports: [
        {
          cardId: 'card-2',
          parsed: { period: { to: '2026-08-31T23:59:59.999Z' } },
        },
        {
          accountId: 'account-1',
          parsed: { period: { to: '2026-08-31T23:59:59.999Z' } },
        },
      ],
      extraction: extraction({ cutoffDate: '2026-09-30' }, [
        line('2026-09-10'),
      ]),
    });

    await executeImport(useCase);

    expect(repo.findPriorStatementImports).toHaveBeenCalledWith({
      userId: 'user-1',
      importId: 'import-1',
      cardId: 'card-1',
      accountId: null,
    });
    expect(lastUpdate(repo).parsed.period).toEqual({
      from: utc(2026, 9, 10).toISOString(),
      to: '2026-09-30T23:59:59.999Z',
    });
  });

  it('expands the computed period to cover movements outside it', async () => {
    const { repo, useCase } = setup({
      context: accountContext(),
      priorImports: [
        {
          accountId: 'account-1',
          parsed: { period: { to: '2026-08-31T23:59:59.999Z' } },
        },
      ],
      extraction: extraction({ cutoffDate: '2026-09-30' }, [
        line('2026-08-25'),
        line('2026-09-10'),
        line('2026-10-02'),
      ]),
    });

    await executeImport(useCase);

    expect(lastUpdate(repo).parsed.period).toEqual({
      from: '2026-08-25T00:00:00.000Z',
      to: '2026-10-02T23:59:59.999Z',
    });
  });

  it('respects an explicit range and does not look up a prior statement', async () => {
    const { repo, useCase } = setup({
      extraction: extraction(
        {
          periodStart: '2026-09-01',
          periodEnd: '2026-09-30',
          cutoffDate: '2026-09-28',
        },
        [line('2026-09-05'), line('2026-09-29')],
      ),
    });

    await executeImport(useCase);

    expect(repo.findPriorStatementImports).not.toHaveBeenCalled();
    expect(lastUpdate(repo).parsed.period).toEqual({
      from: '2026-09-01T00:00:00.000Z',
      to: '2026-09-30T23:59:59.999Z',
    });
  });

  it('expands an explicit range when a line falls outside it', async () => {
    const { repo, useCase } = setup({
      extraction: extraction(
        { periodStart: '2026-09-01', periodEnd: '2026-09-30' },
        [line('2026-08-25'), line('2026-09-10'), line('2026-10-02')],
      ),
    });

    await executeImport(useCase);

    expect(lastUpdate(repo).parsed.period).toEqual({
      from: '2026-08-25T00:00:00.000Z',
      to: '2026-10-02T23:59:59.999Z',
    });
  });

  it('keeps the line-date fallback when there is no range and no cutoff', async () => {
    const { repo, useCase } = setup({
      extraction: extraction({}, [line('2026-09-02'), line('2026-09-05')]),
    });

    await executeImport(useCase);

    expect(repo.findMovementsForMatching).toHaveBeenCalledWith(
      expect.objectContaining({
        from: utc(2026, 9, 2),
        to: endOfUtcDay(2026, 9, 5),
      }),
    );
    expect(lastUpdate(repo).parsed.period).toEqual({
      from: '2026-09-02T00:00:00.000Z',
      to: '2026-09-05T23:59:59.999Z',
    });
  });

  it('never uses dueDate as the period end', async () => {
    const { repo, useCase } = setup({
      extraction: extraction({ dueDate: '2026-10-15' }, [
        line('2026-09-02'),
        line('2026-09-05'),
      ]),
    });

    await executeImport(useCase);

    expect(lastUpdate(repo).parsed.period).toEqual({
      from: '2026-09-02T00:00:00.000Z',
      to: '2026-09-05T23:59:59.999Z',
    });
  });
});
