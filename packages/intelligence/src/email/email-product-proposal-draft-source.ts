import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  EmailProductProposalDraft,
  EmailProductProposalDraftSourcePort,
} from '@personal-os/contracts';
import { EmailProductProposalsService } from './email-product-proposals.service';

/** Adaptador del borrador propio para el paso de Finanzas entre módulos. */
@Injectable()
export class EmailProductProposalDraftSource implements EmailProductProposalDraftSourcePort {
  constructor(private readonly proposals: EmailProductProposalsService) {}

  async readDraft(
    userId: string,
    proposalId: string,
  ): Promise<EmailProductProposalDraft | null> {
    try {
      return await this.proposals.readDraftForApproval(userId, proposalId);
    } catch (error) {
      if (error instanceof NotFoundException) {
        return null;
      }
      throw error;
    }
  }
}
