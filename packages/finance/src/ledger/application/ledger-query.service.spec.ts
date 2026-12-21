import { OPERATION_LEG_ROLE } from '../../shared/domain/transfer';
import { LedgerQueryService } from './ledger-query.service';
import type { LedgerQueryRepositoryPort } from './ports/ledger-query.repository.port';
import type { LedgerTransactionRow } from './ports/ledger.repository.port';

function row(
  overrides: Partial<LedgerTransactionRow> & { id: string; type: string },
): LedgerTransactionRow {
  return {
    userId: 'user-1',
    accountId: null,
    cardId: null,
    amount: 50,
    ledgerAmount: 50,
    amountBaseCurrency: 50,
    currency: 'DOP',
    ledgerCurrency: 'DOP',
    exchangeRate: 1,
    merchant: null,
    description: null,
    notes: null,
    categoryId: null,
    status: 'CONFIRMED',
    source: 'MANUAL',
    transferGroupId: null,
    linkedTransactionId: null,
    transactionDate: new Date('2026-09-11T12:00:00.000Z'),
    createdAt: new Date('2026-09-11T12:00:00.000Z'),
    ...overrides,
  };
}

const logos = {
  resolveUrl: () => null,
  networkLogoUrl: () => null,
};

function createService(repo: Partial<LedgerQueryRepositoryPort>) {
  return new LedgerQueryService(
    repo as LedgerQueryRepositoryPort,
    logos as never,
  );
}

const cardPaymentSource = row({
  id: 'src-1',
  type: 'CARD_PAYMENT',
  legRole: OPERATION_LEG_ROLE.SOURCE,
  accountId: 'acc-1',
  transferGroupId: 'grp-card',
  amount: 1500,
  ledgerAmount: 1500,
  account: { id: 'acc-1', name: 'Cuenta BHD' },
});

const cardPaymentDestination = row({
  id: 'dst-1',
  type: 'CARD_PAYMENT',
  legRole: OPERATION_LEG_ROLE.DESTINATION,
  cardId: 'card-1',
  transferGroupId: 'grp-card',
  amount: 1500,
  ledgerAmount: 1500,
  card: { id: 'card-1', name: 'Tarjeta BHD', network: 'VISA' },
});

describe('LedgerQueryService card payments', () => {
  it('maps the detail opened from the SOURCE leg', async () => {
    const service = createService({
      findTransactionById: jest.fn().mockResolvedValue(cardPaymentSource),
      findTransactionsByTransferGroupId: jest
        .fn()
        .mockResolvedValue([cardPaymentSource, cardPaymentDestination]),
    });

    const mapped = await service.getTransaction('user-1', 'src-1');

    expect(mapped).toMatchObject({
      id: 'src-1',
      type: 'CARD_PAYMENT',
      accountId: 'acc-1',
      accountName: 'Cuenta BHD',
      cardId: null,
      transferToAccountId: null,
      transferToCardId: 'card-1',
      transferToCardName: 'Tarjeta BHD',
    });
  });

  it('maps the detail opened from the DESTINATION leg with its SOURCE counterpart as origin', async () => {
    const service = createService({
      findTransactionById: jest.fn().mockResolvedValue(cardPaymentDestination),
      findTransactionsByTransferGroupId: jest
        .fn()
        .mockResolvedValue([cardPaymentDestination, cardPaymentSource]),
    });

    const mapped = await service.getTransaction('user-1', 'dst-1');

    expect(mapped).toMatchObject({
      id: 'dst-1',
      type: 'CARD_PAYMENT',
      accountId: 'acc-1',
      accountName: 'Cuenta BHD',
      cardId: null,
      transferToAccountId: null,
      transferToCardId: 'card-1',
      transferToCardName: 'Tarjeta BHD',
    });
  });

  it('groups a card payment in the list with operationType CARD_PAYMENT', async () => {
    const service = createService({
      findTransactions: jest.fn().mockResolvedValue([cardPaymentSource]),
      findTransactionsByTransferGroupIds: jest
        .fn()
        .mockResolvedValue([cardPaymentSource, cardPaymentDestination]),
    });

    const page = await service.listTransactions('user-1', {
      groupOperations: true,
    });

    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      kind: 'OPERATION',
      operationType: 'CARD_PAYMENT',
      type: 'CARD_PAYMENT',
      accountId: 'acc-1',
      accountName: 'Cuenta BHD',
      transferToCardId: 'card-1',
      transferToCardName: 'Tarjeta BHD',
    });
    const operation = page.items[0] as {
      legs: Array<{ legRole: string | null }>;
    };
    expect(operation.legs.map((leg) => leg.legRole)).toEqual([
      'SOURCE',
      'DESTINATION',
    ]);
  });

  it('maps the ungrouped list row with account origin and card destination', async () => {
    const service = createService({
      findTransactions: jest.fn().mockResolvedValue([
        {
          ...cardPaymentSource,
          transferCounterpart: cardPaymentDestination,
        },
      ]),
    });

    const page = await service.listTransactions('user-1', {});

    expect(page.items[0]).toMatchObject({
      id: 'src-1',
      type: 'CARD_PAYMENT',
      accountName: 'Cuenta BHD',
      transferToAccountId: null,
      transferToCardId: 'card-1',
      transferToCardName: 'Tarjeta BHD',
    });
  });

  it('keeps a legacy transfer mapped as TRANSFER when detail opens from the CREDIT leg', async () => {
    const legacyDebit = row({
      id: 'legacy-debit',
      type: 'DEBIT',
      accountId: 'acc-from',
      transferGroupId: 'grp-legacy',
      account: { id: 'acc-from', name: 'Nómina' },
    });
    const legacyCredit = row({
      id: 'legacy-credit',
      type: 'CREDIT',
      accountId: 'acc-to',
      transferGroupId: 'grp-legacy',
      account: { id: 'acc-to', name: 'Ahorros' },
    });
    const service = createService({
      findTransactionById: jest.fn().mockResolvedValue(legacyCredit),
      findTransactionsByTransferGroupId: jest
        .fn()
        .mockResolvedValue([legacyDebit, legacyCredit]),
    });

    const mapped = await service.getTransaction('user-1', 'legacy-credit');

    expect(mapped).toMatchObject({
      id: 'legacy-credit',
      type: 'TRANSFER',
      accountName: 'Nómina',
      transferToAccountId: 'acc-to',
      transferToAccountName: 'Ahorros',
    });
  });
});
