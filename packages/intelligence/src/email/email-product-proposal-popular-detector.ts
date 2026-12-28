import type { DetectedEmailProductProposal } from './email-product-proposal-detector';
import {
  detectBankEmailProductProposal,
  type EmailProductProposalDetectionInput,
} from './email-product-proposal-generic-detector';

export type { EmailProductProposalDetectionInput } from './email-product-proposal-generic-detector';

const POPULAR_PRODUCT_LABEL = 'Popular';

/**
 * Para Banco Popular se parte de la clasificación ya guardada en la señal y
 * del dominio del remitente para fijar la institución.
 */
export function detectPopularEmailProductProposal(
  input: EmailProductProposalDetectionInput,
  institution: DetectedEmailProductProposal['institution'],
): DetectedEmailProductProposal[] {
  return detectBankEmailProductProposal({
    input,
    institution,
    productLabel: POPULAR_PRODUCT_LABEL,
  });
}
