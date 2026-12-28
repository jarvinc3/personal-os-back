/**
 * Global catalog of financial institutions shared by Finance and Intelligence.
 * The subtype is detailed; `type` is the institution type the API already uses.
 */
export const INSTITUTION_CATALOG_TYPES = [
  'bank',
  'credit_union',
  'digital_wallet',
  'broker',
] as const;

export type InstitutionCatalogType = (typeof INSTITUTION_CATALOG_TYPES)[number];

export const INSTITUTION_CATALOG_SUBTYPES = [
  'banco',
  'neobanco',
  'microfinanza',
  'asociacion_ahorro',
  'cooperativa',
  'fintech',
  'billetera_digital',
  'broker',
  'broker_internacional',
  'safi',
  'fondo',
] as const;

export type InstitutionCatalogSubtype =
  (typeof INSTITUTION_CATALOG_SUBTYPES)[number];

const SUBTYPE_SET: ReadonlySet<string> = new Set(INSTITUTION_CATALOG_SUBTYPES);

export type InstitutionCatalogEntry = {
  id: string;
  name: string;
  shortName: string;
  type: InstitutionCatalogType;
  subtype: InstitutionCatalogSubtype;
  country: string;
  /** Brand site domain for logos; not necessarily a sender domain. */
  domain: string | null;
  emailDomains: readonly string[];
  matchAliases: readonly string[];
  color: string | null;
  simvRegistration: string | null;
  notes: string | null;
  /** Whether `emailDomains` also match subdomains of each domain. */
  emailSubdomains: boolean;
};

export function isInstitutionCatalogSubtype(
  value: string,
): value is InstitutionCatalogSubtype {
  return SUBTYPE_SET.has(value);
}

export function normalizeInstitutionCatalogDomain(value: string): string {
  return value.trim().replace(/\.$/, '').toLowerCase();
}

export function normalizeInstitutionCatalogText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Resolves the catalog entry for a sender domain: exact matches win, then
 * subdomains when the entry allows them.
 */
export function findInstitutionCatalogByDomain(
  entries: readonly InstitutionCatalogEntry[],
  fromDomain: string,
): InstitutionCatalogEntry | null {
  const domain = normalizeInstitutionCatalogDomain(fromDomain);
  if (!domain) {
    return null;
  }
  const normalized = entries.map((entry) => ({
    entry,
    domains: entry.emailDomains
      .map(normalizeInstitutionCatalogDomain)
      .filter((candidate) => candidate.length > 0),
  }));
  const exact = normalized.find(({ domains }) => domains.includes(domain));
  if (exact) {
    return exact.entry;
  }
  const subdomain = normalized.find(
    ({ entry, domains }) =>
      entry.emailSubdomains &&
      domains.some((candidate) => domain.endsWith(`.${candidate}`)),
  );
  return subdomain?.entry ?? null;
}

/**
 * Entries whose aliases appear in the text (name, provider or service). The
 * most specific alias wins first so callers can pick the first match.
 */
export function findInstitutionCatalogByText(
  entries: readonly InstitutionCatalogEntry[],
  text: string,
): InstitutionCatalogEntry[] {
  const normalizedText = normalizeInstitutionCatalogText(text);
  if (!normalizedText) {
    return [];
  }
  const paddedText = ` ${normalizedText} `;
  return entries
    .map((entry, order) => {
      const aliasLength = entry.matchAliases.reduce((best, alias) => {
        const normalizedAlias = normalizeInstitutionCatalogText(alias);
        if (!normalizedAlias) {
          return best;
        }
        return paddedText.includes(` ${normalizedAlias} `)
          ? Math.max(best, normalizedAlias.length)
          : best;
      }, 0);
      return { entry, aliasLength, order };
    })
    .filter(({ aliasLength }) => aliasLength > 0)
    .sort(
      (left, right) =>
        right.aliasLength - left.aliasLength || left.order - right.order,
    )
    .map(({ entry }) => entry);
}
