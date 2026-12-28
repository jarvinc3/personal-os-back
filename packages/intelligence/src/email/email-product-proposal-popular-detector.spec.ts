import { proposalInstitutionFromCatalogEntry } from './email-product-proposal-banks';
import {
  detectEmailProductProposal as detectEmailWithCatalog,
  type EmailProductProposalDetectionInput,
} from './email-product-proposal-detection';
import { detectPopularEmailProductProposal as detectPopularWithInstitution } from './email-product-proposal-popular-detector';
import {
  INSTITUTION_CATALOG_FIXTURE,
  institutionCatalogEntry,
} from '../../../../test/helpers/institution-catalog.fixture';

function popularInstitution() {
  const institution = proposalInstitutionFromCatalogEntry(
    institutionCatalogEntry('popular'),
  );
  if (!institution) {
    throw new Error('Missing Popular institution in catalog fixture');
  }
  return institution;
}

function detectPopularEmailProductProposal(
  input: EmailProductProposalDetectionInput,
) {
  return detectPopularWithInstitution(input, popularInstitution());
}

function detectEmailProductProposal(input: EmailProductProposalDetectionInput) {
  return detectEmailWithCatalog(input, INSTITUTION_CATALOG_FIXTURE);
}

const popularBase = {
  fromDomain: 'popularenlinea.com',
  subject: 'Notificación de Retiro',
  body: [
    'Gracias por utilizar su Tarjeta Visa Débito Clásica, terminada en 5089.',
    'A continuación detalle de la transacción:',
    'RD$500.00 Peso dominicano 12/10/2026 BANCO POPULAR NACIONAL LO Aprobada',
  ].join(' '),
  movementClass: 'ATM_WITHDRAWAL',
  accountNumberLast4: null,
  last4: '5089',
  currency: 'DOP',
  merchant: 'BANCO POPULAR NACIONAL LO',
};

describe('detectPopularEmailProductProposal', () => {
  it('detects a Popular debit card from an ATM withdrawal', () => {
    const proposals = detectPopularEmailProductProposal(popularBase);

    expect(proposals).toEqual([
      {
        productType: 'CARD',
        name: 'Visa Débito Clásica',
        lastFour: '5089',
        currency: 'DOP',
        accountType: null,
        cardType: 'DEBIT',
        network: 'VISA',
        institution: {
          name: 'Popular',
          type: 'bank',
          domain: 'popularenlinea.com',
          country: 'DO',
        },
        evidence: { label: 'Tarjeta', lastFour: '5089', side: 'CARD' },
      },
    ]);
  });

  it('also proposes the associated account when the email carries its last four', () => {
    const proposals = detectPopularEmailProductProposal({
      ...popularBase,
      fromDomain: 'alertas.popularenlinea.com',
      accountNumberLast4: '3447',
    });

    expect(proposals).toHaveLength(2);
    expect(proposals[0]).toMatchObject({
      productType: 'CARD',
      cardType: 'DEBIT',
      lastFour: '5089',
      institution: { domain: 'popularenlinea.com' },
    });
    expect(proposals[1]).toMatchObject({
      productType: 'ACCOUNT',
      name: 'Cuenta Popular ****3447',
      lastFour: '3447',
      institution: { domain: 'popularenlinea.com' },
      evidence: {
        label: 'Cuenta asociada',
        lastFour: '3447',
        side: 'SOURCE',
      },
    });
  });

  it('proposes the account of a Popular outgoing transfer', () => {
    const proposals = detectPopularEmailProductProposal({
      ...popularBase,
      fromDomain: 'popular.com.do',
      subject: 'Notificaciones Pagos al Instante transferencia enviada',
      body: [
        'Beneficiario: BENEFICIARIO DE PRUEBA',
        'Cuenta o Producto: ******_0011',
        'Monto: RD$ 100.00',
        'Fecha: 12/10/2026',
      ].join(' '),
      movementClass: 'TRANSFER_OUT',
      last4: null,
      accountNumberLast4: '0011',
      merchant: 'BENEFICIARIO DE PRUEBA',
    });

    expect(proposals).toEqual([
      expect.objectContaining({
        productType: 'ACCOUNT',
        name: 'Cuenta Popular ****0011',
        lastFour: '0011',
        currency: 'DOP',
        institution: expect.objectContaining({
          name: 'Popular',
          domain: 'popularenlinea.com',
          country: 'DO',
        }),
        evidence: { label: 'Cuenta', lastFour: '0011', side: 'SOURCE' },
      }),
    ]);
  });

  it('proposes the credited account of a Popular payroll deposit', () => {
    const proposals = detectPopularEmailProductProposal({
      ...popularBase,
      subject: 'Notificación Depósito de Nómina',
      body: 'Le informamos que ha sido acreditado el pago de su nómina en su cuenta terminada en 3447.',
      movementClass: 'PAYROLL',
      last4: null,
      accountNumberLast4: '3447',
      merchant: null,
    });

    expect(proposals).toEqual([
      expect.objectContaining({
        productType: 'ACCOUNT',
        name: 'Cuenta Popular ****3447',
        lastFour: '3447',
        evidence: {
          label: 'Cuenta',
          lastFour: '3447',
          side: 'DESTINATION',
        },
      }),
    ]);
  });

  it('detects a Popular credit card purchase with its network', () => {
    const proposals = detectPopularEmailProductProposal({
      ...popularBase,
      subject: 'Notificación de Consumo',
      body: 'Gracias por utilizar su Tarjeta Mastercard Crédito, terminada en 5555.',
      movementClass: 'PURCHASE',
      last4: '5555',
      currency: 'USD',
    });

    expect(proposals).toEqual([
      expect.objectContaining({
        productType: 'CARD',
        name: 'Mastercard Crédito',
        lastFour: '5555',
        currency: 'USD',
        cardType: 'CREDIT',
        network: 'MASTERCARD',
      }),
    ]);
  });

  it('proposes nothing without a reliable last four', () => {
    expect(
      detectPopularEmailProductProposal({
        ...popularBase,
        last4: null,
        accountNumberLast4: '34',
      }),
    ).toEqual([]);
  });

  it('ignores non-bank senders even when the payload has last four', () => {
    expect(
      detectEmailProductProposal({
        ...popularBase,
        fromDomain: 'example.com',
      }),
    ).toEqual([]);
  });

  it('dispatches supported banks without changing BHD card detection', () => {
    expect(
      detectEmailProductProposal({
        ...popularBase,
        fromDomain: 'bhd.com.do',
        subject: 'BHD Notificación de Transacciones',
        body: 'BHD Notificación de Transacciones Visa Premia # 0000 Detalle de Transacciones',
        movementClass: 'PURCHASE',
        last4: null,
        accountNumberLast4: null,
      }),
    ).toEqual([
      expect.objectContaining({
        productType: 'CARD',
        name: 'Visa Premia',
        lastFour: '0000',
        network: 'VISA',
        cardType: null,
        institution: expect.objectContaining({ domain: 'bhd.com.do' }),
      }),
    ]);
  });
});
