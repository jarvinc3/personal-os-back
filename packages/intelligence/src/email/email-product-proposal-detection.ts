import {
  detectBhdEmailProductProposal,
  type DetectedEmailProductProposal,
} from './email-product-proposal-detector';
import { proposalBankDomainFilters } from './email-product-proposal-banks';
import { detectGenericEmailProductProposal } from './email-product-proposal-generic-detector';
import {
  detectPopularEmailProductProposal,
  popularInstitutionDomain,
  type EmailProductProposalDetectionInput,
} from './email-product-proposal-popular-detector';

export type { EmailProductProposalDetectionInput } from './email-product-proposal-popular-detector';
export { PROPOSAL_BANK_DOMAINS } from './email-product-proposal-banks';
export { proposalBankDomainFilters };

export function detectEmailProductProposal(
  input: EmailProductProposalDetectionInput,
): DetectedEmailProductProposal[] {
  const fromDomain = input.fromDomain.trim().toLowerCase();
  if (fromDomain === 'bhd.com.do' || fromDomain.endsWith('.bhd.com.do')) {
    return detectBhdEmailProductProposal(input);
  }
  if (popularInstitutionDomain(fromDomain)) {
    return detectPopularEmailProductProposal(input);
  }
  return detectGenericEmailProductProposal(input);
}
