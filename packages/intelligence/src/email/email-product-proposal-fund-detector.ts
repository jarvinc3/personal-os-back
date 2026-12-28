import {
  findInstitutionCatalogByText,
  matchesProposalInstitution,
  normalizeInstitutionCatalogText,
  type EmailProductProposalInstitutionCandidate,
  type InstitutionCatalogEntry,
  type InstitutionCatalogType,
} from '@personal-os/contracts';
import type { DetectedEmailProductProposal } from './email-product-proposal-detector';
import type { EmailProductProposalDetectionInput } from './email-product-proposal-generic-detector';

type FundDetectionInput = EmailProductProposalDetectionInput & {
  userInstitutions?: readonly EmailProductProposalInstitutionCandidate[];
};

/**
 * Propone crear la cuenta de inversión cuando el correo reconoce un fondo por
 * aliases del catálogo o por una institución de inversión del dueño.
 */
export function detectFundEmailProductProposal(
  input: FundDetectionInput,
  catalog: readonly InstitutionCatalogEntry[],
): DetectedEmailProductProposal[] {
  const text = [
    input.subject,
    input.body,
    input.serviceProvider,
    input.serviceName,
    input.serviceDescription,
    input.merchant,
  ]
    .filter((value): value is string => Boolean(value))
    .join('\n');
  const normalizedText = normalizeInstitutionCatalogText(text);
  if (!normalizedText) {
    return [];
  }
  const investmentCatalog = catalog.filter((entry) => entry.type === 'broker');
  const catalogMatches = findInstitutionCatalogByText(investmentCatalog, text);
  const userInstitutions = (input.userInstitutions ?? []).filter(
    (institution) =>
      institution.type === undefined || institution.type === 'broker',
  );
  const entry = catalogMatches[0] ?? null;
  const linkedInstitution = entry
    ? userInstitutions.find((institution) =>
        matchesCatalogEntry(institution, entry, normalizedText),
      )
    : userInstitutions.find((institution) =>
        phraseAppears(normalizedText, institution.name),
      );
  if (!entry && !linkedInstitution) {
    return [];
  }
  const institution = institutionFromMatch({
    entry,
    userInstitution: linkedInstitution,
  });
  const currency = readCurrency(input.currency, text);
  const normalizedInstitution = normalizeInstitutionCatalogText(
    institution.name,
  ).replace(/\s+/g, '-');
  return [
    {
      productType: 'ACCOUNT',
      name: `Cuenta ${institution.name}`,
      lastFour: null,
      currency,
      accountType: 'INVESTMENT',
      cardType: null,
      network: null,
      institution,
      evidence: { label: 'Fondo', lastFour: null, side: 'DESTINATION' },
      deduplicationKey: [
        institution.domain ?? normalizedInstitution,
        'ACCOUNT',
        'INVESTMENT',
        normalizedInstitution,
      ].join(':'),
    },
  ];
}

function institutionFromMatch({
  entry,
  userInstitution,
}: {
  entry: InstitutionCatalogEntry | null;
  userInstitution: EmailProductProposalInstitutionCandidate | undefined;
}): DetectedEmailProductProposal['institution'] {
  if (userInstitution) {
    return {
      name: userInstitution.name,
      type: catalogType(userInstitution.type ?? entry?.type),
      domain:
        userInstitution.domain ??
        entry?.domain ??
        entry?.emailDomains[0] ??
        null,
      country: entry?.country ?? 'DO',
    };
  }
  if (!entry) {
    throw new Error('Fund proposal requires a catalog entry or institution');
  }
  return {
    name: entry.shortName,
    type: entry.type,
    domain: entry.domain ?? entry.emailDomains[0] ?? null,
    country: entry.country,
  };
}

function matchesCatalogEntry(
  institution: EmailProductProposalInstitutionCandidate,
  entry: InstitutionCatalogEntry,
  normalizedText: string,
): boolean {
  if (
    matchesProposalInstitution(
      { name: entry.shortName, domain: entry.domain },
      institution,
    )
  ) {
    return true;
  }
  const normalizedInstitution = normalizeInstitutionCatalogText(
    institution.name,
  );
  if (!normalizedInstitution) {
    return false;
  }
  return [entry.shortName, entry.name, ...entry.matchAliases].some(
    (alias) =>
      phraseAppears(normalizedInstitution, alias) ||
      phraseAppears(normalizedText, institution.name),
  );
}

function phraseAppears(normalizedText: string, phrase: string): boolean {
  const normalizedPhrase = normalizeInstitutionCatalogText(phrase);
  if (!normalizedPhrase) {
    return false;
  }
  return ` ${normalizedText} `.includes(` ${normalizedPhrase} `);
}

function readCurrency(currency: string | null, text: string): string {
  const normalized = currency?.trim().toUpperCase() ?? '';
  if (/^[A-Z]{3}$/.test(normalized)) {
    return normalized;
  }
  if (/(?:US\$|\bUSD\b)/i.test(text)) {
    return 'USD';
  }
  return 'DOP';
}

function catalogType(value: string | undefined): InstitutionCatalogType {
  if (
    value === 'bank' ||
    value === 'credit_union' ||
    value === 'digital_wallet' ||
    value === 'broker'
  ) {
    return value;
  }
  return 'broker';
}
