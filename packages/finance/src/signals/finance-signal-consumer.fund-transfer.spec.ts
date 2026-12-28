import type { RoutedSignal } from '@personal-os/contracts';
import { INSTITUTION_CATALOG_FIXTURE } from '../../../../test/helpers/institution-catalog.fixture';
import { createFinanceSignalConsumer } from './signal-consumer.test-setup';

const bankAccount = {
  id: 'bank-1',
  name: 'Ahorro BHD',
  accountNumberLast4: '1001',
  type: 'SAVINGS',
  currency: 'DOP',
  isDefaultForInstitution: false,
  institutionId: 'inst-bhd',
};

const alcanzaInstitution = {
  id: 'inst-alcanza',
  name: 'Alcanza',
  shortName: 'Alcanza',
  type: 'broker',
  domain: 'alcanza.com.do',
  country: 'DO',
};

function investmentAccount(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: 'investment-1',
    name: 'Fondo Alcanza',
    accountNumberLast4: null,
    type: 'INVESTMENT',
    currency: 'DOP',
    isDefaultForInstitution: false,
    institutionId: 'inst-alcanza',
    institutionRef: alcanzaInstitution,
    ...overrides,
  };
}

function fundSignal(
  transaction: Record<string, unknown> = {},
  emailSubject = 'Pago de servicio recurrente satisfactorio',
): RoutedSignal {
  return {
    signalId: 'email-fund-1',
    userId: 'user-1',
    signalType: 'FINANCE.TRANSACTION_DETECTED',
    schemaVersion: 1,
    occurredAt: '2026-12-11T11:55:00.000Z',
    sourceType: 'EMAIL_MESSAGE',
    sourceId: 'message-fund-1',
    payload: {
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
      confidence: 0.99,
      emailSubject,
      transaction: {
        kind: 'TRANSACTION',
        amount: 500,
        transactionDate: '2026-12-11T11:54:01.000Z',
        direction: 'DEBIT',
        movementClass: 'OTHER',
        accountNumberLast4: '1001',
        bankStatusNormalized: 'COMPLETED',
        statusConfidence: 0.99,
        merchant: 'FONDO DE PENSIONES T-3',
        serviceProvider: 'FONDO DE PENSIONES T-3',
        serviceName: 'Aporte Alcanza',
        ...transaction,
      },
    },
  };
}

function setup({
  accounts = [bankAccount, investmentAccount()],
  institutions = [alcanzaInstitution],
  previewTransfer = { kind: 'new' },
}: {
  accounts?: Array<Record<string, unknown>>;
  institutions?: Array<Record<string, unknown>>;
  previewTransfer?: Record<string, unknown>;
} = {}) {
  const prisma = {
    finSignalImport: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn(),
    },
    finAccount: {
      findMany: jest
        .fn()
        .mockImplementation((args: { where?: { type?: string } }) =>
          args.where?.type === 'INVESTMENT' ? accounts : accounts,
        ),
    },
    finInstitution: {
      findMany: jest.fn().mockResolvedValue(institutions),
    },
    finCard: { findMany: jest.fn().mockResolvedValue([]) },
    finCategory: { findMany: jest.fn().mockResolvedValue([]) },
    finTransaction: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
  const importTransaction = {
    execute: jest.fn().mockResolvedValue({ id: 'transaction-1' }),
    executeUnpairedTransfer: jest.fn().mockResolvedValue({ id: 'leg-1' }),
    previewImportedTransfer: jest.fn().mockResolvedValue(previewTransfer),
    executeImportedTransfer: jest.fn().mockResolvedValue({
      kind: 'created',
      transferGroupId: 'transfer-group-1',
      sourceTransactionId: 'transfer-debit-1',
      destinationTransactionId: 'transfer-credit-1',
    }),
  };
  const ledger = {
    findTransactionByImportReference: jest.fn().mockResolvedValue(null),
    findTransactionByExternalReference: jest.fn().mockResolvedValue(null),
    findTransactionsByExternalReference: jest.fn().mockResolvedValue([]),
    findImportedTransactionByEmailMessageId: jest.fn().mockResolvedValue(null),
    findReverseCandidates: jest.fn().mockResolvedValue([]),
    findReverseCandidatesByCard: jest.fn().mockResolvedValue([]),
    findLinkedRefundTotal: jest.fn().mockResolvedValue(0),
    findDedupeCandidate: jest.fn().mockResolvedValue(null),
    findLatestCategoryIdByMerchant: jest.fn().mockResolvedValue(null),
  };
  const consumer = createFinanceSignalConsumer({
    prisma,
    importTransaction,
    ledger,
    reverseTransaction: { execute: jest.fn() },
    cardPaymentImport: {
      preview: jest.fn().mockResolvedValue({ kind: 'new' }),
      execute: jest.fn(),
    },
    merchants: {
      suggest: jest.fn().mockResolvedValue(null),
      resolve: jest.fn().mockResolvedValue(null),
    },
    baseCurrency: { execute: jest.fn().mockResolvedValue('DOP') },
    catalog: {
      listInstitutionCatalog: jest
        .fn()
        .mockResolvedValue(INSTITUTION_CATALOG_FIXTURE),
    },
  });
  return { consumer, prisma, importTransaction };
}

describe('FinanceSignalConsumer fund contributions and withdrawals', () => {
  it('imports a fund contribution as a transfer from the bank account to the investment account', async () => {
    const { consumer, importTransaction } = setup();

    await expect(consumer.consume(fundSignal())).resolves.toMatchObject({
      outcome: 'APPLIED',
      domainReferences: [{ type: 'FinTransaction', id: 'transfer-debit-1' }],
    });

    expect(importTransaction.execute).not.toHaveBeenCalled();
    expect(importTransaction.executeUnpairedTransfer).not.toHaveBeenCalled();
    expect(importTransaction.executeImportedTransfer).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        sourceAccountId: 'bank-1',
        sourceAccountCurrency: 'DOP',
        destinationAccountId: 'investment-1',
        destinationAccountCurrency: 'DOP',
        amount: 500,
        currency: 'DOP',
        description: 'Aporte Alcanza',
        status: 'CONFIRMED',
        importReference: 'email-fund-1',
      }),
    );
  });

  it('inherits the origin account currency when the bank email has no currency', async () => {
    const { consumer, importTransaction } = setup({
      accounts: [bankAccount, investmentAccount()],
    });

    await consumer.consume(fundSignal());

    expect(importTransaction.executeImportedTransfer).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ currency: 'DOP' }),
    );
  });

  it('leaves a fund contribution in review with fund evidence when the investment account is missing', async () => {
    const { consumer, prisma, importTransaction } = setup({
      accounts: [bankAccount],
    });

    await expect(consumer.consume(fundSignal())).resolves.toMatchObject({
      outcome: 'REVIEW_REQUIRED',
      reason: 'TRANSFER_FUND_ACCOUNT_NOT_FOUND',
    });
    expect(importTransaction.executeImportedTransfer).not.toHaveBeenCalled();
    expect(importTransaction.execute).not.toHaveBeenCalled();
    expect(prisma.finSignalImport.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          status: 'REVIEW_REQUIRED',
          reviewReason: 'TRANSFER_FUND_ACCOUNT_NOT_FOUND',
          candidate: expect.objectContaining({
            financeImportEvidence: expect.objectContaining({
              fundInstitution: 'Alcanza',
              fundInstitutionType: 'broker',
              fundDomain: 'alcanza.com.do',
            }),
          }),
        }),
      }),
    );
  });

  it('leaves a fund contribution in review when several investment accounts match', async () => {
    const { consumer, importTransaction } = setup({
      accounts: [
        bankAccount,
        investmentAccount(),
        investmentAccount({
          id: 'investment-2',
          name: 'Fondo Alcanza B',
        }),
      ],
    });

    await expect(consumer.consume(fundSignal())).resolves.toMatchObject({
      outcome: 'REVIEW_REQUIRED',
      reason: 'TRANSFER_FUND_ACCOUNT_AMBIGUOUS',
    });
    expect(importTransaction.executeImportedTransfer).not.toHaveBeenCalled();
  });

  it('does not create a movement for a failed contribution notice', async () => {
    const { consumer, importTransaction } = setup();

    await expect(
      consumer.consume(fundSignal({ bankStatusNormalized: 'FAILED' })),
    ).resolves.toMatchObject({ outcome: 'REJECTED' });
    expect(importTransaction.execute).not.toHaveBeenCalled();
    expect(importTransaction.executeImportedTransfer).not.toHaveBeenCalled();
  });

  it('keeps a service payment that does not match a fund as a regular debit', async () => {
    const { consumer, importTransaction } = setup({
      accounts: [bankAccount],
    });

    await expect(
      consumer.consume(
        fundSignal({
          merchant: 'FUNDACION DE PRUEBA',
          serviceProvider: 'FUNDACION DE PRUEBA',
          serviceName: 'SERVICIO DE PRUEBA',
        }),
      ),
    ).resolves.toMatchObject({ outcome: 'APPLIED' });

    expect(importTransaction.execute).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        accountId: 'bank-1',
        amount: 500,
        currency: 'DOP',
      }),
    );
    expect(importTransaction.executeImportedTransfer).not.toHaveBeenCalled();
  });

  it('inherits the origin account currency for any movement without currency', async () => {
    const { consumer, importTransaction } = setup({
      accounts: [{ ...bankAccount, currency: 'USD' }],
    });

    await consumer.consume(
      fundSignal({
        merchant: 'Market',
        serviceProvider: undefined,
        serviceName: undefined,
        movementClass: 'PURCHASE',
      }),
    );

    expect(importTransaction.execute).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        accountId: 'bank-1',
        currency: 'USD',
      }),
    );
  });

  it('imports a fund withdrawal as a transfer from the investment account to the bank account', async () => {
    const { consumer, importTransaction } = setup();

    await expect(
      consumer.consume(
        fundSignal(
          {
            direction: 'CREDIT',
            movementClass: 'OTHER',
            merchant: 'Alcanza',
            serviceProvider: 'Alcanza',
            serviceName: 'Retiro de fondo Alcanza',
          },
          'Retiro de fondo',
        ),
      ),
    ).resolves.toMatchObject({ outcome: 'APPLIED' });

    expect(importTransaction.executeImportedTransfer).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        sourceAccountId: 'investment-1',
        destinationAccountId: 'bank-1',
        amount: 500,
        currency: 'DOP',
      }),
    );
  });

  it('inherits the withdrawal source currency from the investment account', async () => {
    const { consumer, importTransaction } = setup({
      accounts: [
        { ...bankAccount, currency: 'DOP' },
        investmentAccount({ currency: 'USD' }),
      ],
    });

    await expect(
      consumer.consume(
        fundSignal(
          {
            direction: 'CREDIT',
            movementClass: 'OTHER',
            merchant: 'Alcanza',
            serviceProvider: 'Alcanza',
            serviceName: 'Retiro de fondo Alcanza',
          },
          'Retiro de fondo',
        ),
      ),
    ).resolves.toMatchObject({ outcome: 'APPLIED' });

    expect(importTransaction.executeImportedTransfer).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        sourceAccountId: 'investment-1',
        destinationAccountId: 'bank-1',
        currency: 'USD',
      }),
    );
  });

  it('leaves an ambiguous withdrawal in review without creating a movement', async () => {
    const { consumer, importTransaction } = setup({
      accounts: [
        bankAccount,
        { ...bankAccount, id: 'bank-2', name: 'Otra cuenta' },
        investmentAccount(),
      ],
    });

    await expect(
      consumer.consume(
        fundSignal(
          {
            currency: 'DOP',
            direction: 'CREDIT',
            movementClass: 'OTHER',
            merchant: 'Alcanza',
            serviceProvider: 'Alcanza',
            serviceName: 'Retiro de fondo Alcanza',
          },
          'Retiro de fondo',
        ),
      ),
    ).resolves.toMatchObject({
      outcome: 'REVIEW_REQUIRED',
      reason: 'TRANSFER_ACCOUNT_AMBIGUOUS',
    });
    expect(importTransaction.executeImportedTransfer).not.toHaveBeenCalled();
  });

  it('leaves a pending withdrawal in review without creating a movement', async () => {
    const { consumer, importTransaction } = setup();

    await expect(
      consumer.consume(
        fundSignal(
          {
            kind: 'PENDING',
            bankStatusNormalized: 'PENDING',
            direction: 'CREDIT',
            movementClass: 'OTHER',
            merchant: 'Alcanza',
            serviceProvider: 'Alcanza',
            serviceName: 'Retiro de fondo Alcanza',
          },
          'Retiro de fondo',
        ),
      ),
    ).resolves.toMatchObject({
      outcome: 'REVIEW_REQUIRED',
      reason: 'TRANSFER_NOT_CONFIRMED',
    });
    expect(importTransaction.executeImportedTransfer).not.toHaveBeenCalled();
  });

  it('deduplicates a second notice of the same transfer', async () => {
    const { consumer, importTransaction } = setup({
      previewTransfer: {
        kind: 'duplicate',
        transactionId: 'existing-debit',
        transferGroupId: 'existing-group',
        matchedBy: 'SIMILAR',
      },
    });

    await expect(consumer.consume(fundSignal())).resolves.toMatchObject({
      outcome: 'ALREADY_APPLIED',
      domainReferences: [{ type: 'FinTransaction', id: 'existing-debit' }],
    });
    expect(importTransaction.executeImportedTransfer).not.toHaveBeenCalled();
  });

  it('previews the missing fund review before writing', async () => {
    const { consumer, importTransaction } = setup({
      accounts: [bankAccount],
    });

    const preview = await consumer.preview(fundSignal());

    expect(preview).toMatchObject({
      outcome: 'REVIEW_REQUIRED',
      reason: 'TRANSFER_FUND_ACCOUNT_NOT_FOUND',
    });
    expect(importTransaction.executeImportedTransfer).not.toHaveBeenCalled();
  });
});
