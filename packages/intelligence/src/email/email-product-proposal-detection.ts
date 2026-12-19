import {
  detectBhdEmailProductProposal,
  type DetectedEmailProductProposal,
} from './email-product-proposal-detector';
import {
  detectPopularEmailProductProposal,
  type EmailProductProposalDetectionInput,
} from './email-product-proposal-popular-detector';

export type { EmailProductProposalDetectionInput } from './email-product-proposal-popular-detector';

export const PROPOSAL_BANK_DOMAINS = [
  { domain: 'bhd.com.do', includesSubdomains: false },
  { domain: 'popularenlinea.com', includesSubdomains: true },
  { domain: 'popular.com.do', includesSubdomains: true },
] as const;

export function detectEmailProductProposal(
  input: EmailProductProposalDetectionInput,
): DetectedEmailProductProposal[] {
  const fromDomain = input.fromDomain.trim().toLowerCase();
  if (fromDomain === 'bhd.com.do') {
    return detectBhdEmailProductProposal(input);
  }
  return detectPopularEmailProductProposal(input);
}

export function proposalBankDomainFilters() {
  return PROPOSAL_BANK_DOMAINS.flatMap((bank) => {
    const equals = {
      emailMessage: {
        fromDomain: { equals: bank.domain, mode: 'insensitive' as const },
      },
    };
    if (!bank.includesSubdomains) {
      return [equals];
    }
    return [
      equals,
      {
        emailMessage: {
          fromDomain: {
            endsWith: `.${bank.domain}`,
            mode: 'insensitive' as const,
          },
        },
      },
    ];
  });
}
