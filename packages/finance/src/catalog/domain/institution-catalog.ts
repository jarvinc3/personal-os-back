import {
  isInstitutionCatalogSubtype,
  type InstitutionCatalogEntry,
  type InstitutionCatalogSubtype,
  type InstitutionCatalogType,
} from '@personal-os/contracts';

const API_TYPE_BY_SUBTYPE = {
  banco: 'bank',
  neobanco: 'bank',
  microfinanza: 'bank',
  asociacion_ahorro: 'bank',
  cooperativa: 'credit_union',
  fintech: 'digital_wallet',
  billetera_digital: 'digital_wallet',
  broker: 'broker',
  broker_internacional: 'broker',
  safi: 'broker',
  fondo: 'broker',
} satisfies Record<InstitutionCatalogSubtype, InstitutionCatalogType>;

export function institutionCatalogApiType(
  subtype: InstitutionCatalogSubtype,
): InstitutionCatalogType {
  return API_TYPE_BY_SUBTYPE[subtype];
}

export type InstitutionCatalogRow = {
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

export function toInstitutionCatalogEntry(
  row: InstitutionCatalogRow,
): InstitutionCatalogEntry {
  if (!isInstitutionCatalogSubtype(row.subtype)) {
    throw new Error(`Unknown institution catalog subtype: ${row.subtype}`);
  }
  return {
    id: row.id,
    name: row.name,
    shortName: row.shortName,
    type: institutionCatalogApiType(row.subtype),
    subtype: row.subtype,
    country: row.country,
    domain: row.domain,
    emailDomains: [...row.emailDomains],
    matchAliases: [...row.matchAliases],
    color: row.color,
    simvRegistration: row.simvRegistration,
    notes: row.notes,
    emailSubdomains: row.emailSubdomains,
  };
}
