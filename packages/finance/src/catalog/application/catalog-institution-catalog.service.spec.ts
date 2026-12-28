import { institutionCatalogApiType } from '../domain/institution-catalog';
import { CatalogInstitutionCatalogService } from './catalog-institution-catalog.service';

type CatalogRow = {
  id: string;
  name: string;
  shortName: string;
  subtype: string;
  country: string;
  domain: string | null;
  emailDomains: string[];
  matchAliases: string[];
  color: string | null;
  simvRegistration: string | null;
  notes: string | null;
  emailSubdomains: boolean;
};

function row(
  overrides: Partial<CatalogRow> & Pick<CatalogRow, 'id'>,
): CatalogRow {
  return {
    name: overrides.id,
    shortName: overrides.id,
    subtype: 'banco',
    country: 'DO',
    domain: null,
    emailDomains: [],
    matchAliases: [],
    color: null,
    simvRegistration: null,
    notes: null,
    emailSubdomains: true,
    ...overrides,
  };
}

function createService(rows: CatalogRow[]) {
  const repo = { listEntries: jest.fn().mockResolvedValue(rows) };
  const service = new CatalogInstitutionCatalogService(repo as never);
  return { service, repo };
}

describe('CatalogInstitutionCatalogService', () => {
  it('maps every detailed subtype to the API institution type', () => {
    expect(institutionCatalogApiType('banco')).toBe('bank');
    expect(institutionCatalogApiType('neobanco')).toBe('bank');
    expect(institutionCatalogApiType('microfinanza')).toBe('bank');
    expect(institutionCatalogApiType('asociacion_ahorro')).toBe('bank');
    expect(institutionCatalogApiType('cooperativa')).toBe('credit_union');
    expect(institutionCatalogApiType('fintech')).toBe('digital_wallet');
    expect(institutionCatalogApiType('billetera_digital')).toBe(
      'digital_wallet',
    );
    expect(institutionCatalogApiType('broker')).toBe('broker');
    expect(institutionCatalogApiType('broker_internacional')).toBe('broker');
    expect(institutionCatalogApiType('safi')).toBe('broker');
    expect(institutionCatalogApiType('fondo')).toBe('broker');
  });

  it('returns Qik as a bank with subtype neobanco', async () => {
    const { service } = createService([
      row({
        id: 'qik',
        name: 'Qik Banco Digital Dominicano, S.A. – Banco Múltiple',
        shortName: 'Qik',
        subtype: 'neobanco',
        domain: 'qik.do',
        emailDomains: ['qik.do', 'qik.com.do'],
        matchAliases: ['qik'],
        color: '#F26A1B',
      }),
    ]);

    await expect(service.listInstitutionCatalog()).resolves.toEqual([
      {
        id: 'qik',
        name: 'Qik Banco Digital Dominicano, S.A. – Banco Múltiple',
        shortName: 'Qik',
        type: 'bank',
        subtype: 'neobanco',
        country: 'DO',
        domain: 'qik.do',
        emailDomains: ['qik.do', 'qik.com.do'],
        matchAliases: ['qik'],
        color: '#F26A1B',
        simvRegistration: null,
        notes: null,
        emailSubdomains: true,
      },
    ]);
  });

  it('finds Alcanza by an alias in the service text', async () => {
    const { service } = createService([
      row({
        id: 'alcanza',
        name: 'Alcanza',
        shortName: 'Alcanza',
        subtype: 'fondo',
        domain: 'alcanza.com.do',
        matchAliases: ['alcanza', 'aporte alcanza', 'fondo de pensiones t-3'],
      }),
      row({ id: 'banreservas', name: 'Banreservas', shortName: 'Banreservas' }),
    ]);

    const matches =
      await service.findInstitutionCatalogByText('Aporte Alcanza');

    expect(matches.map((item) => item.id)).toEqual(['alcanza']);
    expect(matches[0]).toMatchObject({ type: 'broker', subtype: 'fondo' });
  });

  it('rejects an unknown subtype from the database', async () => {
    const { service } = createService([
      row({ id: 'raro', subtype: 'publico' }),
    ]);

    await expect(service.listInstitutionCatalog()).rejects.toThrow(
      'Unknown institution catalog subtype: publico',
    );
  });
});
