import type { EmailProductProposalInstitutionCandidate } from '@personal-os/contracts';
import { INSTITUTION_CATALOG_FIXTURE } from '../../../../test/helpers/institution-catalog.fixture';
import { detectFundEmailProductProposal } from './email-product-proposal-fund-detector';
import type { EmailProductProposalDetectionInput } from './email-product-proposal-generic-detector';

const input: EmailProductProposalDetectionInput = {
  fromDomain: 'bhd.com.do',
  subject: 'Pago de servicio recurrente satisfactorio',
  body: [
    'Producto origen: DO00BCBH000000000XXXXXXX1001',
    'Monto: 500.00',
    'Proveedor del servicio: FONDO DE PENSIONES T-3',
    'Servicio: Aporte Alcanza',
  ].join('\n'),
  movementClass: 'OTHER',
  accountNumberLast4: '1001',
  last4: null,
  currency: null,
  merchant: 'FONDO DE PENSIONES T-3',
  serviceProvider: 'FONDO DE PENSIONES T-3',
  serviceName: 'Aporte Alcanza',
};

describe('detectFundEmailProductProposal', () => {
  it('proposes an investment account without number from a catalog alias', () => {
    const proposals = detectFundEmailProductProposal(
      { ...input, userInstitutions: [] },
      INSTITUTION_CATALOG_FIXTURE,
    );

    expect(proposals).toEqual([
      {
        productType: 'ACCOUNT',
        name: 'Cuenta Alcanza',
        lastFour: null,
        currency: 'DOP',
        accountType: 'INVESTMENT',
        cardType: null,
        network: null,
        institution: {
          name: 'Alcanza',
          type: 'broker',
          domain: 'alcanza.com.do',
          country: 'DO',
        },
        evidence: { label: 'Fondo', lastFour: null, side: 'DESTINATION' },
        deduplicationKey: 'alcanza.com.do:ACCOUNT:INVESTMENT:alcanza',
      },
    ]);
  });

  it('reuses an existing user institution when its name matches', () => {
    const userInstitutions: EmailProductProposalInstitutionCandidate[] = [
      {
        id: 'institution-1',
        name: 'Fondo Alcanza',
        domain: null,
        type: 'broker',
      },
    ];

    const [proposal] = detectFundEmailProductProposal(
      { ...input, userInstitutions },
      INSTITUTION_CATALOG_FIXTURE,
    );

    expect(proposal?.institution).toEqual({
      name: 'Fondo Alcanza',
      type: 'broker',
      domain: 'alcanza.com.do',
      country: 'DO',
    });
    expect(proposal?.name).toBe('Cuenta Fondo Alcanza');
  });

  it('ignores a service that is not a fund in the catalog or user institutions', () => {
    expect(
      detectFundEmailProductProposal(
        {
          ...input,
          body: 'Proveedor del servicio: FUNDACION DE PRUEBA Servicio: SERVICIO DE PRUEBA',
          merchant: 'FUNDACION DE PRUEBA',
          serviceProvider: 'FUNDACION DE PRUEBA',
          serviceName: 'SERVICIO DE PRUEBA',
        },
        INSTITUTION_CATALOG_FIXTURE,
      ),
    ).toEqual([]);
  });
});
