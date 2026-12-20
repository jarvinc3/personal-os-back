import type { DetectedEmailProductProposal } from './email-product-proposal-detector';
import {
  detectBankEmailProductProposal,
  type EmailProductProposalDetectionInput,
} from './email-product-proposal-generic-detector';

export type { EmailProductProposalDetectionInput } from './email-product-proposal-generic-detector';

const POPULAR_DOMAINS = ['popularenlinea.com', 'popular.com.do'] as const;
const POPULAR_INSTITUTION = {
  name: 'Banco Popular Dominicano',
  type: 'bank' as const,
  country: 'DO' as const,
};
const POPULAR_PRODUCT_LABEL = 'Popular';

export function popularInstitutionDomain(fromDomain: string): string | null {
  const normalized = fromDomain.trim().toLowerCase();
  return (
    POPULAR_DOMAINS.find(
      (domain) => normalized === domain || normalized.endsWith(`.${domain}`),
    ) ?? null
  );
}

/**
 * Para Banco Popular se parte de la clasificación ya guardada en la señal y
 * del dominio del remitente para fijar la institución.
 */
export function detectPopularEmailProductProposal(
  input: EmailProductProposalDetectionInput,
): DetectedEmailProductProposal[] {
  const domain = popularInstitutionDomain(input.fromDomain);
  if (!domain) {
    return [];
  }
  return detectBankEmailProductProposal({
    input,
    institution: { ...POPULAR_INSTITUTION, domain },
    productLabel: POPULAR_PRODUCT_LABEL,
  });
}
