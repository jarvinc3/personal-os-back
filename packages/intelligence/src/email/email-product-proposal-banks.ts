import type { DetectedEmailProductProposal } from './email-product-proposal-detector';

type ProposalInstitution = DetectedEmailProductProposal['institution'];

type KnownProposalBank = {
  readonly name: string;
  readonly domain: string;
  readonly aliases: readonly string[];
};

type ProposalBankDomainMatch = {
  equals?: string;
  endsWith?: string;
  contains?: string;
};

type ProposalBankDomainFilter = {
  emailMessage: {
    fromDomain: ProposalBankDomainMatch & { mode: 'insensitive' };
  };
};

const KNOWN_PROPOSAL_BANKS: readonly KnownProposalBank[] = [
  { name: 'BHD', domain: 'bhd.com.do', aliases: ['bhd.com.do'] },
  {
    name: 'Banco Popular Dominicano',
    domain: 'popularenlinea.com',
    aliases: ['popularenlinea.com', 'popular.com.do'],
  },
  { name: 'Qik', domain: 'qik.do', aliases: ['qik.do', 'qik.com.do'] },
  { name: 'APAP', domain: 'apap.com.do', aliases: ['apap.com.do'] },
  {
    name: 'Banco Santa Cruz',
    domain: 'bsc.com.do',
    aliases: ['bsc.com.do', 'santacruz.com.do', 'bancosantacruz.com.do'],
  },
  {
    name: 'Banreservas',
    domain: 'banreservas.com',
    aliases: ['banreservas.com'],
  },
  {
    name: 'Scotiabank',
    domain: 'scotiabank.com.do',
    aliases: ['scotiabank.com.do'],
  },
  {
    name: 'López de Haro',
    domain: 'bancolopezdeharo.com',
    aliases: ['bancolopezdeharo.com'],
  },
  { name: 'Vimenca', domain: 'vimenca.com', aliases: ['vimenca.com'] },
  {
    name: 'Caribe',
    domain: 'bancocaribe.com.do',
    aliases: ['bancocaribe.com.do'],
  },
  {
    name: 'Promerica',
    domain: 'promerica.com.do',
    aliases: ['promerica.com.do'],
  },
  { name: 'BDI', domain: 'bdi.com.do', aliases: ['bdi.com.do'] },
  { name: 'Alaver', domain: 'alaver.com.do', aliases: ['alaver.com.do'] },
];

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

export const PROPOSAL_BANK_DOMAINS = KNOWN_PROPOSAL_BANKS.flatMap((bank) =>
  bank.aliases.map((domain) => ({ domain, includesSubdomains: true })),
);

export function proposalBankDomainFilters(): ProposalBankDomainFilter[] {
  return [...knownBankDomainFilters(), ...genericBankDomainFilters()];
}

function knownBankDomainFilters(): ProposalBankDomainFilter[] {
  return PROPOSAL_BANK_DOMAINS.flatMap((bank) => {
    const equals = bankDomainFilter({ equals: bank.domain });
    if (!bank.includesSubdomains) {
      return [equals];
    }
    return [equals, bankDomainFilter({ endsWith: `.${bank.domain}` })];
  });
}

function genericBankDomainFilters(): ProposalBankDomainFilter[] {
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

export function resolveProposalBankInstitution(
  fromDomain: string,
): ProposalInstitution | null {
  const normalized = fromDomain.trim().toLowerCase();
  if (!normalized) {
    return null;
  }
  const known = findKnownProposalBank(normalized);
  if (known) {
    return toProposalInstitution(known);
  }
  return deriveUnlistedProposalBankInstitution(normalized);
}

function findKnownProposalBank(domain: string): KnownProposalBank | null {
  return (
    KNOWN_PROPOSAL_BANKS.find((bank) =>
      bank.aliases.some(
        (alias) => domain === alias || domain.endsWith(`.${alias}`),
      ),
    ) ?? null
  );
}

function deriveUnlistedProposalBankInstitution(
  domain: string,
): ProposalInstitution | null {
  const registrable = registrableDomain(domain);
  if (!registrable || !isUnlistedBankDomain(registrable)) {
    return null;
  }
  return toProposalInstitution({
    name: deriveBankName(registrable),
    domain: registrable,
  });
}

function toProposalInstitution({
  name,
  domain,
}: {
  name: string;
  domain: string;
}): ProposalInstitution {
  return { name, type: 'bank', domain, country: 'DO' };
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
