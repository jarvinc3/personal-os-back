import {
  findInstitutionCatalogByText,
  normalizeInstitutionCatalogText,
  type InstitutionCatalogEntry,
} from '@personal-os/contracts';

export type FundAccountCandidate = {
  id: string;
  name: string;
  currency: string;
  type?: string | null;
  institutionId: string | null;
  institutionRef?: FundInstitutionCandidate | null;
};

export type FundInstitutionCandidate = {
  id: string;
  name: string;
  shortName?: string | null;
  type: string;
  domain: string | null;
  country?: string;
};

export type FundInstitutionInfo = {
  name: string;
  type: string;
  domain: string | null;
  country: string;
  catalogId: string | null;
};

export type FundMatch = {
  matched: boolean;
  accounts: readonly FundAccountCandidate[];
  institution: FundInstitutionInfo | null;
  multipleInstitutions: boolean;
};

export type FundTransferDirection = 'CONTRIBUTION' | 'WITHDRAWAL';

const WITHDRAWAL_PATTERN =
  /\b(retiros?|rescates?|rescatar|redencion(?:es)?|redimir|withdraw(?:al|als)?|redeem(?:ption)?)\b/;
const CONTRIBUTION_PATTERN =
  /\b(aportes?|contribucion(?:es)?|abonos?|depositos?)\b/;

/**
 * Cruza el texto visible del correo con las instituciones de inversión del
 * dueño y con los aliases del catálogo global de fondos.
 */
export function matchInvestmentFund({
  text,
  catalog,
  institutions,
  accounts,
}: {
  text: string;
  catalog: readonly InstitutionCatalogEntry[];
  institutions: readonly FundInstitutionCandidate[];
  accounts: readonly FundAccountCandidate[];
}): FundMatch {
  const normalizedText = normalizeInstitutionCatalogText(text);
  if (!normalizedText) {
    return emptyMatch();
  }
  const investmentCatalog = catalog.filter((entry) => entry.type === 'broker');
  const catalogMatches = findInstitutionCatalogByText(investmentCatalog, text);
  const accountInstitutionIds = new Set(
    accounts.flatMap((account) =>
      account.institutionId ? [account.institutionId] : [],
    ),
  );
  const eligibleInstitutions = institutions.filter(
    (institution) =>
      institution.type === 'broker' ||
      accountInstitutionIds.has(institution.id),
  );
  const directInstitutionMatches = eligibleInstitutions.filter(
    (institution) =>
      phraseAppears(normalizedText, institution.name) ||
      Boolean(
        institution.shortName &&
        phraseAppears(normalizedText, institution.shortName),
      ),
  );
  if (!catalogMatches.length && !directInstitutionMatches.length) {
    return emptyMatch();
  }

  const matchedInstitutionIds = new Set<string>();
  for (const entry of catalogMatches) {
    for (const institution of eligibleInstitutions) {
      if (institutionMatchesCatalogEntry(institution, entry)) {
        matchedInstitutionIds.add(institution.id);
      }
    }
  }
  for (const institution of directInstitutionMatches) {
    matchedInstitutionIds.add(institution.id);
  }
  const matchedAccounts = accounts.filter(
    (account) =>
      account.institutionId !== null &&
      matchedInstitutionIds.has(account.institutionId),
  );
  const institution = fundInstitutionInfo({
    catalogMatches,
    institutionMatches: eligibleInstitutions.filter((institution) =>
      matchedInstitutionIds.has(institution.id),
    ),
  });
  return {
    matched: true,
    accounts: matchedAccounts,
    institution,
    multipleInstitutions:
      catalogMatches.length > 1 ||
      (catalogMatches.length === 0 && matchedInstitutionIds.size > 1),
  };
}

export function resolveFundTransferDirection({
  candidate,
  text,
}: {
  candidate: {
    direction?: string;
    movementClass?: string;
  };
  text: string;
}): FundTransferDirection | null {
  const normalized = normalizeInstitutionCatalogText(text);
  if (WITHDRAWAL_PATTERN.test(normalized)) {
    return 'WITHDRAWAL';
  }
  if (CONTRIBUTION_PATTERN.test(normalized)) {
    return 'CONTRIBUTION';
  }
  if (
    candidate.movementClass === 'TRANSFER_IN' ||
    candidate.direction === 'CREDIT'
  ) {
    return 'WITHDRAWAL';
  }
  if (
    candidate.movementClass === 'TRANSFER_OUT' ||
    candidate.direction === 'DEBIT' ||
    candidate.movementClass === 'OTHER' ||
    candidate.movementClass === 'PURCHASE'
  ) {
    return 'CONTRIBUTION';
  }
  return null;
}

function emptyMatch(): FundMatch {
  return {
    matched: false,
    accounts: [],
    institution: null,
    multipleInstitutions: false,
  };
}

function institutionMatchesCatalogEntry(
  institution: FundInstitutionCandidate,
  entry: InstitutionCatalogEntry,
): boolean {
  const domain = institution.domain?.trim().toLowerCase();
  if (domain && entry.domain?.trim().toLowerCase() === domain) {
    return true;
  }
  const names = [entry.shortName, entry.name, ...entry.matchAliases].filter(
    (name): name is string => Boolean(name),
  );
  const institutionNames = [institution.name, institution.shortName].filter(
    (name): name is string => Boolean(name),
  );
  return institutionNames.some((institutionName) =>
    names.some((name) =>
      phraseAppears(normalizeInstitutionCatalogText(institutionName), name),
    ),
  );
}

function fundInstitutionInfo({
  catalogMatches,
  institutionMatches,
}: {
  catalogMatches: readonly InstitutionCatalogEntry[];
  institutionMatches: readonly FundInstitutionCandidate[];
}): FundInstitutionInfo | null {
  const entry = catalogMatches[0];
  if (entry) {
    return {
      name: entry.shortName,
      type: entry.type,
      domain: entry.domain ?? entry.emailDomains[0] ?? null,
      country: entry.country,
      catalogId: entry.id,
    };
  }
  const institution = institutionMatches[0];
  if (!institution) {
    return null;
  }
  return {
    name: institution.name,
    type: institution.type,
    domain: institution.domain,
    country: institution.country ?? 'DO',
    catalogId: null,
  };
}

function phraseAppears(normalizedText: string, phrase: string): boolean {
  const normalizedPhrase = normalizeInstitutionCatalogText(phrase);
  if (!normalizedPhrase) {
    return false;
  }
  return ` ${normalizedText} `.includes(` ${normalizedPhrase} `);
}
