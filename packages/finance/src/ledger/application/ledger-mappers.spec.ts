import {
  mapLedgerTransaction,
  mapLogicalTransaction,
  mapOperation,
} from './ledger-mappers';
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

describe('mapLogicalTransaction', () => {
  it('keeps standalone DEBIT/CREDIT types', () => {
    const mapped = mapLogicalTransaction(
      row({ id: 'd1', type: 'DEBIT', accountId: 'acc-1' }),
    );
    expect(mapped.type).toBe('DEBIT');
    expect(mapped.transferToAccountId).toBeNull();
  });

  it('exposes a transfer as a single TRANSFER with origin and destination', () => {
    const debit = row({
      id: 'd1',
      type: 'DEBIT',
      accountId: 'acc-from',
      transferGroupId: 'grp-1',
      account: { id: 'acc-from', name: 'Nómina' },
    });
    const credit = row({
      id: 'c1',
      type: 'CREDIT',
      accountId: 'acc-to',
      transferGroupId: 'grp-1',
      account: { id: 'acc-to', name: 'Ahorros' },
    });
    const mapped = mapLogicalTransaction(debit, credit);
    expect(mapped.type).toBe('TRANSFER');
    expect(mapped.accountName).toBe('Nómina');
    expect(mapped.transferToAccountName).toBe('Ahorros');
    expect(mapped.transferToAccountId).toBe('acc-to');
    expect(mapped.transferToAmount).toBe('50');
    expect(mapped.transferToCurrency).toBe('DOP');
    expect(mapped.transferEstimated).toBe(false);
    expect(mapped.institutionLogoUrl).toBeNull();
    expect(mapped.transferToNetworkLogoUrl).toBeNull();
  });

  it('reads the received amount and pair rate from the destination leg', () => {
    const debit = row({
      id: 'd1',
      type: 'DEBIT',
      accountId: 'acc-from',
      transferGroupId: 'grp-1',
      amount: 100,
      ledgerAmount: 100,
      exchangeRate: 1,
    });
    const credit = row({
      id: 'c1',
      type: 'CREDIT',
      accountId: 'acc-to',
      transferGroupId: 'grp-1',
      amount: 19,
      ledgerAmount: 19,
      currency: 'USD',
      ledgerCurrency: 'USD',
      exchangeRate: 0.19,
      isEstimated: false,
    });

    const mapped = mapLogicalTransaction(debit, credit);

    expect(mapped.amount).toBe('100');
    expect(mapped.exchangeRate).toBe('0.19');
    expect(mapped.transferToAmount).toBe('19');
    expect(mapped.transferToCurrency).toBe('USD');
    expect(mapped.transferEstimated).toBe(false);
  });

  it('copies institution and network logos onto the origin and the counterpart', () => {
    const logos = {
      resolveUrl: (row?: { logoUrl?: string | null } | null) =>
        row?.logoUrl ?? null,
      networkLogoUrl: (network: string | null | undefined) =>
        network === 'VISA' ? 'https://cdn.example/visa.png' : null,
    };
    const mapped = mapLogicalTransaction(
      row({
        id: 'd1',
        type: 'DEBIT',
        cardId: 'card-1',
        transferGroupId: 'grp-1',
        card: {
          id: 'card-1',
          name: 'Visa Nómina',
          network: 'VISA',
          institution: { logoUrl: 'https://cdn.example/bhd.png' },
        },
      }),
      row({
        id: 'c1',
        type: 'CREDIT',
        accountId: 'acc-to',
        transferGroupId: 'grp-1',
        account: {
          id: 'acc-to',
          name: 'Ahorros',
          institutionRef: { logoUrl: 'https://cdn.example/popular.png' },
        },
      }),
      logos,
    );
    expect(mapped.institutionLogoUrl).toBe('https://cdn.example/bhd.png');
    expect(mapped.network).toBe('VISA');
    expect(mapped.networkLogoUrl).toBe('https://cdn.example/visa.png');
    expect(mapped.transferToNetwork).toBeNull();
    expect(mapped.transferToInstitutionLogoUrl).toBe(
      'https://cdn.example/popular.png',
    );
    expect(mapped.transferToNetworkLogoUrl).toBeNull();
  });

  it('does not rewrite physical legs used by create-transfer responses', () => {
    const debit = mapLedgerTransaction(
      row({
        id: 'd1',
        type: 'DEBIT',
        transferGroupId: 'grp-1',
      }),
    );
    expect(debit.type).toBe('DEBIT');
  });

  it('exposes how much a movement can be edited by status', () => {
    expect(
      mapLedgerTransaction(
        row({ id: 'c1', type: 'DEBIT', status: 'CONFIRMED' }),
      ).editable,
    ).toBe('METADATA');
    expect(
      mapLedgerTransaction(row({ id: 'p1', type: 'DEBIT', status: 'PENDING' }))
        .editable,
    ).toBe('FULL');
    expect(
      mapLedgerTransaction(row({ id: 'r1', type: 'DEBIT', status: 'REVERSED' }))
        .editable,
    ).toBe('NOTES');
  });

  it('groups every leg of a transfer into one operation', () => {
    const operation = mapOperation([
      row({
        id: 'd1',
        type: 'DEBIT',
        accountId: 'acc-from',
        legRole: 'SOURCE',
        transferGroupId: 'grp-1',
      }),
      row({
        id: 'c1',
        type: 'CREDIT',
        accountId: 'acc-to',
        legRole: 'DESTINATION',
        transferGroupId: 'grp-1',
      }),
      row({
        id: 'f1',
        type: 'DEBIT',
        accountId: 'acc-from',
        legRole: 'FEE',
        transferGroupId: 'grp-1',
      }),
    ]);

    expect(operation.kind).toBe('OPERATION');
    expect(operation.operationType).toBe('TRANSFER');
    expect(operation.type).toBe('TRANSFER');
    expect(operation.legs.map((leg) => leg.legRole)).toEqual([
      'SOURCE',
      'DESTINATION',
      'FEE',
    ]);
  });

  it('maps a card payment from its SOURCE leg with account origin and card destination', () => {
    const source = row({
      id: 'src-1',
      type: 'CARD_PAYMENT',
      legRole: 'SOURCE',
      accountId: 'acc-1',
      transferGroupId: 'grp-card',
      account: { id: 'acc-1', name: 'Cuenta BHD' },
    });
    const destination = row({
      id: 'dst-1',
      type: 'CARD_PAYMENT',
      legRole: 'DESTINATION',
      cardId: 'card-1',
      transferGroupId: 'grp-card',
      card: { id: 'card-1', name: 'Tarjeta BHD' },
    });

    const mapped = mapLogicalTransaction(source, destination);

    expect(mapped.type).toBe('CARD_PAYMENT');
    expect(mapped.accountId).toBe('acc-1');
    expect(mapped.accountName).toBe('Cuenta BHD');
    expect(mapped.cardId).toBeNull();
    expect(mapped.transferToAccountId).toBeNull();
    expect(mapped.transferToCardId).toBe('card-1');
    expect(mapped.transferToCardName).toBe('Tarjeta BHD');
  });

  it('resolves the SOURCE counterpart when a card payment is opened from its DESTINATION leg', () => {
    const source = row({
      id: 'src-1',
      type: 'CARD_PAYMENT',
      legRole: 'SOURCE',
      accountId: 'acc-1',
      transferGroupId: 'grp-card',
      account: { id: 'acc-1', name: 'Cuenta BHD' },
    });
    const destination = row({
      id: 'dst-1',
      type: 'CARD_PAYMENT',
      legRole: 'DESTINATION',
      cardId: 'card-1',
      transferGroupId: 'grp-card',
      card: { id: 'card-1', name: 'Tarjeta BHD' },
    });

    const mapped = mapLogicalTransaction(destination, source);

    expect(mapped.id).toBe('dst-1');
    expect(mapped.type).toBe('CARD_PAYMENT');
    expect(mapped.accountId).toBe('acc-1');
    expect(mapped.accountName).toBe('Cuenta BHD');
    expect(mapped.transferToCardId).toBe('card-1');
    expect(mapped.transferToCardName).toBe('Tarjeta BHD');
  });

  it('groups a card payment as a CARD_PAYMENT operation', () => {
    const operation = mapOperation([
      row({
        id: 'src-1',
        type: 'CARD_PAYMENT',
        legRole: 'SOURCE',
        accountId: 'acc-1',
        transferGroupId: 'grp-card',
        account: { id: 'acc-1', name: 'Cuenta BHD' },
      }),
      row({
        id: 'dst-1',
        type: 'CARD_PAYMENT',
        legRole: 'DESTINATION',
        cardId: 'card-1',
        transferGroupId: 'grp-card',
        card: { id: 'card-1', name: 'Tarjeta BHD' },
      }),
    ]);

    expect(operation.kind).toBe('OPERATION');
    expect(operation.operationType).toBe('CARD_PAYMENT');
    expect(operation.type).toBe('CARD_PAYMENT');
    expect(operation.accountName).toBe('Cuenta BHD');
    expect(operation.transferToCardId).toBe('card-1');
    expect(operation.transferToCardName).toBe('Tarjeta BHD');
    expect(operation.legs.map((leg) => leg.legRole)).toEqual([
      'SOURCE',
      'DESTINATION',
    ]);
  });

  it('keeps resolving a legacy transfer without legRole from the CREDIT leg', () => {
    const debit = row({
      id: 'd1',
      type: 'DEBIT',
      accountId: 'acc-from',
      transferGroupId: 'grp-legacy',
      account: { id: 'acc-from', name: 'Nómina' },
    });
    const credit = row({
      id: 'c1',
      type: 'CREDIT',
      accountId: 'acc-to',
      transferGroupId: 'grp-legacy',
      account: { id: 'acc-to', name: 'Ahorros' },
    });

    const mapped = mapLogicalTransaction(credit, debit);

    expect(mapped.type).toBe('TRANSFER');
    expect(mapped.accountName).toBe('Nómina');
    expect(mapped.transferToAccountId).toBe('acc-to');
    expect(mapped.transferToAccountName).toBe('Ahorros');
  });
});
