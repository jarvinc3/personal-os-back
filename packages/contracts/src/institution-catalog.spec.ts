import {
  findInstitutionCatalogByDomain,
  findInstitutionCatalogByText,
  isInstitutionCatalogSubtype,
  normalizeInstitutionCatalogText,
  type InstitutionCatalogEntry,
} from './institution-catalog';

function entry(
  overrides: Partial<InstitutionCatalogEntry> &
    Pick<InstitutionCatalogEntry, 'id'>,
): InstitutionCatalogEntry {
  return {
    name: overrides.id,
    shortName: overrides.id,
    type: 'bank',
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

const CATALOG: readonly InstitutionCatalogEntry[] = [
  entry({
    id: 'bhd',
    name: 'Banco BHD',
    shortName: 'BHD',
    domain: 'bhd.com.do',
    emailDomains: ['bhd.com.do'],
    matchAliases: ['banco bhd', 'bhd'],
    emailSubdomains: false,
  }),
  entry({
    id: 'qik',
    name: 'Qik Banco Digital Dominicano, S.A. – Banco Múltiple',
    shortName: 'Qik',
    subtype: 'neobanco',
    domain: 'qik.do',
    emailDomains: ['qik.do', 'qik.com.do'],
    matchAliases: ['qik'],
  }),
  entry({
    id: 'popular',
    name: 'Banco Popular Dominicano',
    shortName: 'Popular',
    domain: 'popularenlinea.com',
    emailDomains: ['popularenlinea.com', 'popular.com.do'],
    matchAliases: ['banco popular', 'popular dominicano', 'popular'],
  }),
  entry({
    id: 'alcanza',
    name: 'Alcanza',
    shortName: 'Alcanza',
    subtype: 'fondo',
    type: 'broker',
    domain: 'alcanza.com.do',
    matchAliases: ['alcanza', 'aporte alcanza', 'fondo de pensiones t-3'],
  }),
  entry({
    id: 'bhdfondos',
    name: 'Sociedad Administradora de Fondos de Inversión BHD, S.A.',
    shortName: 'BHD Fondos',
    subtype: 'safi',
    type: 'broker',
    domain: 'bhdfondos.com.do',
    emailDomains: ['bhdfondos.com.do'],
    matchAliases: ['bhd fondos', 'safi bhd'],
  }),
];

describe('institution catalog contracts', () => {
  it('recognizes sender domains from emailDomains and respects subdomain rules', () => {
    expect(findInstitutionCatalogByDomain(CATALOG, 'mail.qik.com.do')?.id).toBe(
      'qik',
    );
    expect(
      findInstitutionCatalogByDomain(CATALOG, 'alertas.popularenlinea.com')?.id,
    ).toBe('popular');
    expect(findInstitutionCatalogByDomain(CATALOG, 'bhd.com.do')?.id).toBe(
      'bhd',
    );
    expect(
      findInstitutionCatalogByDomain(CATALOG, 'alertas.bhd.com.do'),
    ).toBeNull();
    expect(findInstitutionCatalogByDomain(CATALOG, 'example.com')).toBeNull();
  });

  it('matches Alcanza by its aliases in the email text', () => {
    expect(
      findInstitutionCatalogByText(
        CATALOG,
        'Pago de servicio Aporte Alcanza',
      ).map((item) => item.id),
    ).toEqual(['alcanza']);
    expect(
      findInstitutionCatalogByText(CATALOG, 'FONDO DE PENSIONES T-3').map(
        (item) => item.id,
      ),
    ).toEqual(['alcanza']);
  });

  it('orders matches by the longest alias and normalizes accents', () => {
    const matches = findInstitutionCatalogByText(
      CATALOG,
      'Transferencia a Banco Popular Dominicano',
    );

    expect(matches.map((item) => item.id)).toEqual(['popular']);
    expect(normalizeInstitutionCatalogText('  Aporte   Alcanza ')).toBe(
      'aporte alcanza',
    );
  });

  it('validates the closed subtype catalog', () => {
    expect(isInstitutionCatalogSubtype('neobanco')).toBe(true);
    expect(isInstitutionCatalogSubtype('safi')).toBe(true);
    expect(isInstitutionCatalogSubtype('publico')).toBe(false);
  });
});
