import {
  findInstitutionCatalogByDomain,
  type InstitutionCatalogEntry,
} from '@personal-os/contracts';
import type { DetectedEmailProductProposal } from './email-product-proposal-detector';

type ProposalInstitution = DetectedEmailProductProposal['institution'];

type ProposalBankDomainMatch = {
  equals?: string;
  endsWith?: string;
  contains?: string;
};

export type ProposalBankDomainFilter = {
  emailMessage: {
    fromDomain: ProposalBankDomainMatch & { mode: 'insensitive' };
  };
};

const GENERIC_BANK_DOMAIN_STEMS = [
  'banco',
  'bank',
  'banca',
  'cooper',
  'financ',
] as const;

const SECOND_LEVEL_DO_SUFFIXES = new Set([
  'com.do',
  'net.do',
  'org.do',
  'sld.do',
  'gov.do',
  'gob.do',
  'edu.do',
  'mil.do',
  'art.do',
  'info.do',
  'nom.do',
  'web.do',
]);

export function proposalBankDomainFilters(
  catalog: readonly InstitutionCatalogEntry[],
): ProposalBankDomainFilter[] {
  return [
    ...proposalKnownBankDomainFilters(catalog),
    ...proposalGenericBankDomainFilters(),
  ];
}

export function proposalKnownBankDomainFilters(
  catalog: readonly InstitutionCatalogEntry[],
): ProposalBankDomainFilter[] {
  return catalog.flatMap((entry) =>
    entry.emailDomains.flatMap((domain) => {
      const equals = bankDomainFilter({ equals: domain });
      if (!entry.emailSubdomains) {
        return [equals];
      }
      return [equals, bankDomainFilter({ endsWith: `.${domain}` })];
    }),
  );
}

export function proposalGenericBankDomainFilters(): ProposalBankDomainFilter[] {
  return GENERIC_BANK_DOMAIN_STEMS.map((stem) =>
    bankDomainFilter({ contains: stem }),
  );
}

function bankDomainFilter(
  match: ProposalBankDomainMatch,
): ProposalBankDomainFilter {
  return {
    emailMessage: {
      fromDomain: { ...match, mode: 'insensitive' },
    },
  };
}

export function proposalInstitutionFromCatalogEntry(
  entry: InstitutionCatalogEntry,
): ProposalInstitution | null {
  const domain = entry.domain ?? entry.emailDomains[0];
  if (!domain) {
    return null;
  }
  return {
    name: entry.shortName,
    type: entry.type,
    domain,
    country: entry.country,
  };
}

export function resolveProposalInstitution(
  catalog: readonly InstitutionCatalogEntry[],
  fromDomain: string,
): ProposalInstitution | null {
  const normalized = fromDomain.trim().toLowerCase();
  if (!normalized) {
    return null;
  }
  const entry = findInstitutionCatalogByDomain(catalog, normalized);
  if (entry) {
    const institution = proposalInstitutionFromCatalogEntry(entry);
    if (institution) {
      return institution;
    }
  }
  return deriveUnlistedProposalBankInstitution(normalized);
}

function deriveUnlistedProposalBankInstitution(
  domain: string,
): ProposalInstitution | null {
  const registrable = registrableDomain(domain);
  if (!registrable || !isUnlistedBankDomain(registrable)) {
    return null;
  }
  return {
    name: deriveBankName(registrable),
    type: 'bank',
    domain: registrable,
    country: 'DO',
  };
}

function registrableDomain(domain: string): string | null {
  const labels = domain.split('.').filter(Boolean);
  if (labels.length < 2) {
    return null;
  }
  const lastTwo = labels.slice(-2).join('.');
  if (labels.length >= 3 && SECOND_LEVEL_DO_SUFFIXES.has(lastTwo)) {
    return labels.slice(-3).join('.');
  }
  return lastTwo;
}

function isUnlistedBankDomain(domain: string): boolean {
  const label = domain.split('.')[0] ?? '';
  const normalized = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const tokens = normalized.split(/[^a-z0-9]+/).filter(Boolean);
  return tokens.some((token) =>
    GENERIC_BANK_DOMAIN_STEMS.some((stem) => token.startsWith(stem)),
  );
}

function deriveBankName(domain: string): string {
  const label = domain.split('.')[0] ?? domain;
  const words = label.split(/[-_]+/).filter(Boolean);
  if (!words.length) {
    return domain;
  }
  return words
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join(' ');
}
