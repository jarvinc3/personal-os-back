import {
  findInstitutionCatalogByDomain,
  type InstitutionCatalogEntry,
} from '@personal-os/contracts';
import {
  detectBhdEmailProductProposal,
  type DetectedEmailProductProposal,
} from './email-product-proposal-detector';
import { proposalInstitutionFromCatalogEntry } from './email-product-proposal-banks';
import {
  detectPopularEmailProductProposal,
  type EmailProductProposalDetectionInput,
} from './email-product-proposal-popular-detector';
import { detectGenericEmailProductProposal } from './email-product-proposal-generic-detector';

export type { EmailProductProposalDetectionInput } from './email-product-proposal-popular-detector';

const BHD_CATALOG_ID = 'bhd';
const POPULAR_CATALOG_ID = 'popular';

export function detectEmailProductProposal(
  input: EmailProductProposalDetectionInput,
  catalog: readonly InstitutionCatalogEntry[],
): DetectedEmailProductProposal[] {
  const entry = findInstitutionCatalogByDomain(catalog, input.fromDomain);
  if (entry?.id === BHD_CATALOG_ID) {
    const institution = proposalInstitutionFromCatalogEntry(entry);
    if (institution) {
      return detectBhdEmailProductProposal(input, institution);
    }
  }
  if (entry?.id === POPULAR_CATALOG_ID) {
    const institution = proposalInstitutionFromCatalogEntry(entry);
    if (institution) {
      return detectPopularEmailProductProposal(input, institution);
    }
  }
  return detectGenericEmailProductProposal(input, catalog);
}
