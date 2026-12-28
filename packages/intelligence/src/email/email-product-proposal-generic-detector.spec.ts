import {
  proposalBankDomainFilters,
  proposalKnownBankDomainFilters,
  resolveProposalInstitution,
} from './email-product-proposal-banks';
import { detectEmailProductProposal as detectEmailWithCatalog } from './email-product-proposal-detection';
import {
  detectGenericEmailProductProposal as detectGenericWithCatalog,
  type EmailProductProposalDetectionInput,
} from './email-product-proposal-generic-detector';
import { INSTITUTION_CATALOG_FIXTURE } from '../../../../test/helpers/institution-catalog.fixture';

function detectEmailProductProposal(input: EmailProductProposalDetectionInput) {
  return detectEmailWithCatalog(input, INSTITUTION_CATALOG_FIXTURE);
}

function detectGenericEmailProductProposal(
  input: EmailProductProposalDetectionInput,
) {
  return detectGenericWithCatalog(input, INSTITUTION_CATALOG_FIXTURE);
}

const baseInput: EmailProductProposalDetectionInput = {
  fromDomain: 'qik.do',
  subject: 'Usaste tu tarjeta de crédito Qik',
  body: 'Se hizo una transacción de RD$ 150.00 en KASA con tu tarjeta crédito Qik que termina en 53*************9876.',
  movementClass: 'PURCHASE',
  accountNumberLast4: null,
  last4: '9876',
  currency: 'DOP',
  merchant: 'KASA',
};

describe('detectGenericEmailProductProposal', () => {
  it('detects a Qik credit card purchase from AI data', () => {
    const proposals = detectEmailProductProposal(baseInput);

    expect(proposals).toEqual([
      {
        productType: 'CARD',
        name: 'Tarjeta Qik ****9876',
        lastFour: '9876',
        currency: 'DOP',
        accountType: null,
        cardType: 'CREDIT',
        network: null,
        institution: {
          name: 'Qik',
          type: 'bank',
          domain: 'qik.do',
          country: 'DO',
        },
        evidence: { label: 'Tarjeta', lastFour: '9876', side: 'CARD' },
      },
    ]);
  });

  it('detects a Qik ACH deposit as the destination account', () => {
    const proposals = detectEmailProductProposal({
      ...baseInput,
      fromDomain: 'mail.qik.com.do',
      subject: 'Titular de Prueba, has recibido un depósito a tu cuenta Qik.',
      body: 'Has recibido un depósito en tu cuenta Qik. XXXXXXX3695 Método de envío ACH.',
      movementClass: 'TRANSFER_IN',
      accountNumberLast4: '3695',
      last4: null,
      currency: null,
      merchant: 'BANCO BHD LEON',
    });

    expect(proposals).toEqual([
      {
        productType: 'ACCOUNT',
        name: 'Cuenta Qik ****3695',
        lastFour: '3695',
        currency: 'DOP',
        accountType: null,
        cardType: null,
        network: null,
        institution: {
          name: 'Qik',
          type: 'bank',
          domain: 'qik.do',
          country: 'DO',
        },
        evidence: { label: 'Cuenta', lastFour: '3695', side: 'DESTINATION' },
      },
    ]);
  });

  it('detects a Qik Toke received in the same canonical institution', () => {
    const proposals = detectEmailProductProposal({
      ...baseInput,
      fromDomain: 'qik.com.do',
      subject: 'Te han enviado un Toke',
      body: 'Has recibido RD$ 100.00 por parte de REMITENTE DE PRUEBA en tu Cuenta en pesos *2581.',
      movementClass: 'TRANSFER_IN',
      accountNumberLast4: '2581',
      last4: null,
      currency: 'DOP',
      merchant: 'REMITENTE DE PRUEBA',
    });

    expect(proposals).toEqual([
      expect.objectContaining({
        productType: 'ACCOUNT',
        name: 'Cuenta Qik ****2581',
        lastFour: '2581',
        institution: {
          name: 'Qik',
          type: 'bank',
          domain: 'qik.do',
          country: 'DO',
        },
        evidence: {
          label: 'Cuenta',
          lastFour: '2581',
          side: 'DESTINATION',
        },
      }),
    ]);
  });

  it('detects an APAP card purchase in dollars', () => {
    const proposals = detectEmailProductProposal({
      ...baseInput,
      fromDomain: 'apap.com.do',
      subject: 'APAP, Notificaciones',
      body: [
        'Tu tarjeta de Crédito titular-Visa Gold Sirena APAP terminada en 4021 presenta una transacción.',
        'Moneda: USD dólar estadounidense. Comercio: ARAJET, S.A.',
      ].join(' '),
      movementClass: 'PURCHASE',
      last4: '4021',
      currency: 'USD',
      merchant: 'ARAJET, S.A.',
    });

    expect(proposals).toEqual([
      expect.objectContaining({
        productType: 'CARD',
        name: 'Visa Gold Sirena APAP',
        lastFour: '4021',
        currency: 'USD',
        cardType: 'CREDIT',
        network: 'VISA',
        institution: {
          name: 'APAP',
          type: 'bank',
          domain: 'apap.com.do',
          country: 'DO',
        },
      }),
    ]);
  });

  it('proposes the APAP credit card and its source account on a card payment', () => {
    const proposals = detectEmailProductProposal({
      ...baseInput,
      fromDomain: 'statements.apap.com.do',
      subject: 'APAP, Notificaciones',
      body: 'Tu titular Visa Gold Sirena terminada en 4021 ha recibido un pago con el siguiente detalle.',
      movementClass: 'CARD_PAYMENT',
      last4: '4021',
      accountNumberLast4: '7788',
      currency: 'DOP',
      merchant: null,
    });

    expect(proposals).toEqual([
      expect.objectContaining({
        productType: 'CARD',
        name: 'Tarjeta APAP ****4021',
        lastFour: '4021',
        cardType: 'CREDIT',
        institution: expect.objectContaining({
          name: 'APAP',
          domain: 'apap.com.do',
        }),
        evidence: { label: 'Tarjeta', lastFour: '4021', side: 'CARD' },
      }),
      expect.objectContaining({
        productType: 'ACCOUNT',
        name: 'Cuenta APAP ****7788',
        lastFour: '7788',
        institution: expect.objectContaining({
          name: 'APAP',
          domain: 'apap.com.do',
        }),
        evidence: { label: 'Cuenta', lastFour: '7788', side: 'SOURCE' },
      }),
    ]);
  });

  it('detects a Banco Santa Cruz card purchase and normalizes its aliases', () => {
    const input: EmailProductProposalDetectionInput = {
      ...baseInput,
      fromDomain: 'bsc.com.do',
      subject: 'Notificación, Banco Santa Cruz',
      body: 'Te notificamos que desde tu tarjeta de Crédito Clásica terminada en 4821 fue realizada la siguiente transacción.',
      movementClass: 'PURCHASE',
      last4: '4821',
      currency: 'DOP',
      merchant: 'CARREFOUR CDH SANTO DOMINGODO',
    };

    const primary = detectEmailProductProposal(input);
    const alias = detectEmailProductProposal({
      ...input,
      fromDomain: 'santacruz.com.do',
    });
    const legacy = detectEmailProductProposal({
      ...input,
      fromDomain: 'alertas.bancosantacruz.com.do',
    });

    expect(primary).toEqual([
      expect.objectContaining({
        productType: 'CARD',
        name: 'Clásica',
        lastFour: '4821',
        cardType: 'CREDIT',
        institution: {
          name: 'Santa Cruz',
          type: 'bank',
          domain: 'bsc.com.do',
          country: 'DO',
        },
      }),
    ]);
    expect(alias[0]?.name).toBe('Clásica');
    expect(legacy[0]?.name).toBe('Clásica');
    expect(alias[0]?.institution).toEqual(primary[0]?.institution);
    expect(legacy[0]?.institution).toEqual(primary[0]?.institution);
    const keys = [primary, alias, legacy].map(([proposal]) =>
      [
        proposal?.institution.domain,
        proposal?.productType,
        proposal?.lastFour,
      ].join(':'),
    );
    expect(new Set(keys)).toEqual(new Set(['bsc.com.do:CARD:4821']));
  });

  it('derives the institution of an unlisted bank from its registrable domain', () => {
    const proposals = detectGenericEmailProductProposal({
      ...baseInput,
      fromDomain: 'notificaciones.banco-ejemplo.com.do',
      subject: 'Notificación de consumo',
      body: 'Se realizó un consumo con tu tarjeta terminada en 4455.',
      movementClass: 'PURCHASE',
      last4: '4455',
      currency: 'DOP',
      merchant: 'TIENDA DE PRUEBA',
    });

    expect(proposals).toEqual([
      expect.objectContaining({
        productType: 'CARD',
        name: 'Tarjeta Banco Ejemplo ****4455',
        lastFour: '4455',
        institution: {
          name: 'Banco Ejemplo',
          type: 'bank',
          domain: 'banco-ejemplo.com.do',
          country: 'DO',
        },
      }),
    ]);
  });

  it('builds discovery filters from the catalog domains and bank indicators', () => {
    const filters = JSON.stringify(
      proposalBankDomainFilters(INSTITUTION_CATALOG_FIXTURE),
    );
    const known = JSON.stringify(
      proposalKnownBankDomainFilters(INSTITUTION_CATALOG_FIXTURE),
    );

    expect(known).toContain('"equals":"bhd.com.do"');
    expect(known).not.toContain('.bhd.com.do');
    expect(known).toContain('"endsWith":".bsc.com.do"');
    expect(filters).toContain('qik.do');
    expect(filters).toContain('apap.com.do');
    expect(filters).toContain('bsc.com.do');
    expect(filters).toContain('santacruz.com.do');
    expect(filters).toContain('banreservas.com');
    expect(filters).toContain('"contains":"banco"');
  });

  it('keeps BHD limited to its exact sender domain', () => {
    expect(
      resolveProposalInstitution(INSTITUTION_CATALOG_FIXTURE, 'bhd.com.do'),
    ).toEqual({
      name: 'BHD',
      type: 'bank',
      domain: 'bhd.com.do',
      country: 'DO',
    });
    expect(
      resolveProposalInstitution(
        INSTITUTION_CATALOG_FIXTURE,
        'alertas.bhd.com.do',
      ),
    ).toBeNull();
    expect(
      detectEmailProductProposal({
        ...baseInput,
        fromDomain: 'alertas.bhd.com.do',
        subject: 'BHD Notificación de Transacciones',
        body: 'BHD Notificación de Transacciones Visa Premia # 4821 Detalle de Transacciones',
        movementClass: 'PURCHASE',
        last4: '4821',
      }),
    ).toEqual([]);
  });

  it('rejects bank-like indicators that appear only in a subdomain', () => {
    expect(
      resolveProposalInstitution(
        INSTITUTION_CATALOG_FIXTURE,
        'noticias.banco.example.com',
      ),
    ).toBeNull();
    expect(
      resolveProposalInstitution(
        INSTITUTION_CATALOG_FIXTURE,
        'financ.correo.example.com.do',
      ),
    ).toBeNull();
    expect(
      detectGenericEmailProductProposal({
        ...baseInput,
        fromDomain: 'noticias.banco.example.com',
        last4: '4455',
      }),
    ).toEqual([]);
  });

  it('proposes nothing without a reliable last four', () => {
    expect(
      detectGenericEmailProductProposal({
        ...baseInput,
        last4: null,
        accountNumberLast4: '34',
      }),
    ).toEqual([]);
  });

  it('ignores non-bank senders even with reliable last four and purchase data', () => {
    expect(
      detectEmailProductProposal({
        ...baseInput,
        fromDomain: 'example.com',
      }),
    ).toEqual([]);
    expect(
      detectGenericEmailProductProposal({
        ...baseInput,
        fromDomain: 'tienda.com.do',
      }),
    ).toEqual([]);
  });

  it('proposes nothing for statement notices or marketing without a card movement', () => {
    expect(
      detectEmailProductProposal({
        ...baseInput,
        fromDomain: 'santacruz.com.do',
        subject: 'Banco Santa Cruz - Estado Tarjeta de Credito (4821)',
        body: 'Adjunto te remitimos el estado de cuenta de tu Tarjeta de Crédito BSC.',
        movementClass: null,
        last4: '4821',
        currency: null,
      }),
    ).toEqual([]);
    expect(
      detectEmailProductProposal({
        ...baseInput,
        fromDomain: 'apap.com.do',
        subject: 'Promoción de tarjeta APAP',
        body: 'Solicita tu tarjeta Visa APAP con beneficios exclusivos.',
        movementClass: null,
        last4: null,
        currency: null,
      }),
    ).toEqual([]);
  });
});
