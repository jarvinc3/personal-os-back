import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AiCapabilityError,
  EMAIL_PRODUCT_PROPOSAL_DRAFT_SOURCE,
  defineAiAction,
  executeDeclaredCapability,
  type AiActionPreview,
  type AiCapabilityDefinition,
  type AiCapabilityProvider,
  type AiExecutionContext,
  type EmailProductProposalDraft,
  type EmailProductProposalDraftSourcePort,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import { FinanceEmailProductProposalCatalog } from '../catalog/application/email-product-proposal-catalog';
import { financeActionInput } from './finance-action-input';

const CAPABILITY_ID = 'finance_email_product_create';
const IRREVERSIBLE_WARNING =
  'Esta acción no se puede deshacer: el producto queda en Finanzas y puede crear movimientos al reevaluar los correos.';

const CREATE_INPUT = z
  .object({
    proposalId: z
      .string()
      .min(1)
      .describe('Id de la propuesta de producto que se está aprobando.'),
  })
  .strict();

function kindLabel(draft: EmailProductProposalDraft): string {
  return draft.productType === 'ACCOUNT' ? 'cuenta' : 'tarjeta';
}

function kindTitle(draft: EmailProductProposalDraft): string {
  return draft.productType === 'ACCOUNT' ? 'Cuenta' : 'Tarjeta';
}

/**
 * Paso de Finanzas al aprobar una propuesta de correo: crea o reutiliza la
 * cuenta o tarjeta del borrador propio. Se registra como acción aparte en el
 * grupo de la aprobación y siempre pide confirmación.
 */
@Injectable()
export class FinanceEmailProductAiCapabilities implements AiCapabilityProvider {
  readonly moduleSlug = 'finance';

  constructor(
    private readonly catalog: FinanceEmailProductProposalCatalog,
    @Optional()
    @Inject(EMAIL_PRODUCT_PROPOSAL_DRAFT_SOURCE)
    private readonly draftSource?: EmailProductProposalDraftSourcePort,
  ) {}

  describe(): readonly AiCapabilityDefinition[] {
    return [this.createDefinition()];
  }

  isAvailable(ctx: AiExecutionContext): boolean {
    return Boolean(ctx.userId && this.draftSource);
  }

  execute(
    ctx: AiExecutionContext,
    capabilityId: string,
    args: unknown,
  ): Promise<JsonObject> {
    return executeDeclaredCapability({
      definitions: this.describe(),
      ctx,
      capabilityId,
      args,
    });
  }

  private createDefinition(): AiCapabilityDefinition {
    return defineAiAction({
      id: CAPABILITY_ID,
      moduleSlug: this.moduleSlug,
      title: 'Crear el producto de una propuesta de correo',
      version: 1,
      description:
        'Crea en Finanzas la cuenta o tarjeta de una propuesta de correo propia. Es el paso de Finanzas de la aprobación entre módulos; siempre pide confirmación y no se puede deshacer.',
      input: financeActionInput(CREATE_INPUT),
      outputSchema: { type: 'object', additionalProperties: true },
      effect: 'WRITE',
      actionPolicy: 'CONFIRM_REQUIRED',
      reversibility: 'IRREVERSIBLE',
      confirmation: 'ALWAYS',
      handler: (ctx, args) => this.createProduct(ctx, args),
      preview: (ctx, args) => this.productPreview(ctx, args),
    });
  }

  private async createProduct(
    ctx: AiExecutionContext,
    args: JsonObject,
  ): Promise<JsonObject> {
    const input = CREATE_INPUT.parse(args);
    const draft = await this.readDraft(ctx, input.proposalId);
    try {
      const created = await this.catalog.createOrReuse(ctx.userId, draft);
      return {
        proposalId: input.proposalId,
        productId: created.productId,
        duplicate: created.duplicate,
      };
    } catch (error) {
      throw mapDomainError(error);
    }
  }

  private async productPreview(
    ctx: AiExecutionContext,
    args: JsonObject,
  ): Promise<AiActionPreview> {
    const input = CREATE_INPUT.parse(args);
    const draft = await this.readDraft(ctx, input.proposalId);
    return {
      summary: `Se crea la ${kindLabel(draft)} ${draft.name} en ${draft.institution.name}`,
      total: 1,
      examples: [
        {
          label: draft.name,
          detail: `${kindTitle(draft)} en ${draft.institution.name} · ****${draft.lastFour}`,
        },
      ],
      warnings: [IRREVERSIBLE_WARNING],
    };
  }

  private async readDraft(
    ctx: AiExecutionContext,
    proposalId: string,
  ): Promise<EmailProductProposalDraft> {
    if (!this.draftSource) {
      throw new AiCapabilityError(
        'CAPABILITY_UNAVAILABLE',
        'Email product proposal source is unavailable',
        { capabilityId: CAPABILITY_ID },
      );
    }
    const draft = await this.draftSource.readDraft(ctx.userId, proposalId);
    if (!draft) {
      throw new AiCapabilityError(
        'EMAIL_PRODUCT_PROPOSAL_NOT_FOUND',
        'Not found: EMAIL_PRODUCT_PROPOSAL_NOT_FOUND',
        { proposalId },
      );
    }
    return draft;
  }
}

function mapDomainError(error: unknown): AiCapabilityError {
  if (error instanceof AiCapabilityError) {
    return error;
  }
  if (error instanceof NotFoundException) {
    return new AiCapabilityError(
      'EMAIL_PRODUCT_PROPOSAL_NOT_FOUND',
      error.message,
      { code: 'EMAIL_PRODUCT_PROPOSAL_NOT_FOUND' },
    );
  }
  if (error instanceof ConflictException) {
    return new AiCapabilityError(
      'EMAIL_PRODUCT_PROPOSAL_CONFLICT',
      error.message,
      { code: 'EMAIL_PRODUCT_PROPOSAL_CONFLICT' },
    );
  }
  if (error instanceof BadRequestException) {
    return new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      error.message,
      { code: 'CAPABILITY_INVALID_ARGUMENTS' },
    );
  }
  return new AiCapabilityError(
    'CAPABILITY_EXECUTION_FAILED',
    error instanceof Error ? error.message : 'Product creation failed',
  );
}
