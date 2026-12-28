import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@personal-os/config';
import {
  AiCapabilityError,
  type AiActionPreview,
  type AiActionPlannedStep,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import type { PrismaService } from '@personal-os/database';
import { AiEvidenceService } from '../evidence/ai-evidence.service';
import {
  CONNECT_INPUT,
  EMPTY_INPUT,
  MESSAGE_GET_INPUT,
  MESSAGE_LIST_INPUT,
  PROPOSAL_APPROVE_INPUT,
  PROPOSAL_DISCARD_INPUT,
  PROPOSAL_DISCOVER_INPUT,
  PROPOSAL_LIST_INPUT,
  PROPOSAL_UPDATE_INPUT,
  SAMPLE_IMPORT_INPUT,
  SAMPLE_IMPORT_STATUS_INPUT,
  SYNC_BHD_INPUT,
  parseUsageDays,
  runDomain,
} from './ai-email-ai-inputs';
import {
  serializeMessageDetail,
  serializeMessageSummary,
  serializeProposalApproval,
  serializeProposalDiscovery,
  serializeProposalView,
  toJsonObject,
} from './ai-email-ai-views';
import type { EmailTextViewMasking } from './email-text-masking';
import { readEmailHolderIdentity } from './email-holder-identity';
import {
  APPROVE_PROPOSAL_CAPABILITY_ID,
  DISCOVER_WARNING,
  EMAIL_SYNC_WARNING,
  FINANCE_PRODUCT_CAPABILITY_ID,
  IRREVERSIBLE_APPROVE_WARNING,
  IRREVERSIBLE_DISCARD_WARNING,
} from './ai-email-ai-constants';
import type { AiEmailAiCapabilityOperations } from './ai-email-ai-definitions';
import { MAX_DISCOVERY_LIMIT } from './email-product-proposals.constants';
import { EmailProductProposalsService } from './email-product-proposals.service';
import type { ProposalView } from './email-product-proposals.types';
import { EmailSampleImportService } from './email-sample-import.service';
import { EmailUsageService } from './email-usage.service';
import { GmailSyncService } from './gmail-sync.service';
import { AiEmailSourceService } from './ai-email-source.service';

export type AiEmailAiOperationDeps = {
  email: AiEmailSourceService;
  sync: GmailSyncService;
  usage: EmailUsageService;
  evidence: AiEvidenceService;
  proposals: EmailProductProposalsService;
  sampleImport: EmailSampleImportService;
  prisma: PrismaService;
  config: ConfigService<Env, true>;
};

type ProposalPatch = Omit<
  ReturnType<typeof PROPOSAL_UPDATE_INPUT.parse>,
  'proposalId'
>;

function proposalPatchOf(
  input: ReturnType<typeof PROPOSAL_UPDATE_INPUT.parse>,
): ProposalPatch {
  const { proposalId, ...patch } = input;
  void proposalId;
  return patch;
}

function previewResult(build: () => AiActionPreview): Promise<AiActionPreview> {
  try {
    return Promise.resolve(build());
  } catch (error) {
    return Promise.reject(
      error instanceof Error ? error : new Error(String(error)),
    );
  }
}

function productKindLabel(productType: 'ACCOUNT' | 'CARD'): string {
  return productType === 'ACCOUNT' ? 'cuenta' : 'tarjeta';
}

function productKindTitle(productType: 'ACCOUNT' | 'CARD'): string {
  return productType === 'ACCOUNT' ? 'Cuenta' : 'Tarjeta';
}

function productLastFour(lastFour: string | null): string {
  return lastFour ? ` · ****${lastFour}` : '';
}

function proposalExample(view: ProposalView): {
  label: string;
  detail: string;
} {
  const kind = productKindTitle(view.productType);
  const institution = view.draft.institution.name;
  return {
    label: view.draft.name,
    detail: `${kind} en ${institution}${productLastFour(view.draft.lastFour)}`,
  };
}

function describePatchFields(patch: ProposalPatch): string {
  const labels: Record<string, string> = {
    name: 'nombre',
    accountType: 'tipo de cuenta',
    cardType: 'tipo de tarjeta',
    currency: 'moneda',
    lastFour: 'últimos 4',
    accountNumber: 'número de cuenta',
    network: 'red',
    accountId: 'cuenta asociada',
    institutionName: 'institución',
    institutionType: 'tipo de institución',
    institutionDomain: 'dominio de la institución',
    institutionCountry: 'país de la institución',
  };
  const changed = Object.keys(patch).filter(
    (key) => patch[key as keyof ProposalPatch] !== undefined,
  );
  if (!changed.length) {
    return 'sin campos nuevos';
  }
  return changed.map((key) => labels[key] ?? key).join(', ');
}

/** Implementación de las operaciones de correo y propuestas del módulo `ai`. */
export class AiEmailAiOperations implements AiEmailAiCapabilityOperations {
  private readonly email: AiEmailSourceService;
  private readonly sync: GmailSyncService;
  private readonly usage: EmailUsageService;
  private readonly evidence: AiEvidenceService;
  private readonly proposals: EmailProductProposalsService;
  private readonly sampleImport: EmailSampleImportService;
  private readonly prisma: PrismaService;
  private readonly config: ConfigService<Env, true>;

  constructor({
    email,
    sync,
    usage,
    evidence,
    proposals,
    sampleImport,
    prisma,
    config,
  }: AiEmailAiOperationDeps) {
    this.email = email;
    this.sync = sync;
    this.usage = usage;
    this.evidence = evidence;
    this.proposals = proposals;
    this.sampleImport = sampleImport;
    this.prisma = prisma;
    this.config = config;
  }

  private async emailTextMasking(
    userId: string,
  ): Promise<EmailTextViewMasking> {
    const identity = await readEmailHolderIdentity(this.prisma, userId);
    const bankSenderDomains = this.config.get('AI_EMAIL_BANK_SENDER_DOMAINS', {
      infer: true,
    });
    return {
      ...identity,
      preserveEmailDomains: bankSenderDomains ?? [],
    };
  }

  private assertPilotAvailable(): void {
    if (this.config.get('NODE_ENV', { infer: true }) === 'production') {
      throw new AiCapabilityError(
        'CAPABILITY_UNAVAILABLE',
        'Operation not available in production',
        { code: 'PILOT_ONLY' },
      );
    }
  }

  async dashboard(ctx: AiExecutionContext): Promise<JsonObject> {
    return runDomain({
      run: async () => {
        const [dashboard, syncSnapshot] = await Promise.all([
          this.email.dashboard(ctx.userId),
          this.sync.getSyncSnapshotForUser(ctx.userId),
        ]);
        if (!dashboard.connection.connected) {
          return toJsonObject(dashboard);
        }
        return toJsonObject({
          ...dashboard,
          connection: { ...dashboard.connection, ...syncSnapshot },
        });
      },
    });
  }

  async messageList(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    const input = MESSAGE_LIST_INPUT.parse(args);
    const [page, masking] = await Promise.all([
      runDomain({
        run: () =>
          this.email.listMessages({
            userId: ctx.userId,
            cursor: input.cursor,
            limit: input.limit,
            q: input.q,
            status: input.status,
          }),
      }),
      this.emailTextMasking(ctx.userId),
    ]);
    return {
      items: page.items.map((item) => serializeMessageSummary(item, masking)),
      hasMore: page.hasMore,
      nextCursor: page.nextCursor,
    };
  }

  async messageGet(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    const input = MESSAGE_GET_INPUT.parse(args);
    const [message, masking] = await Promise.all([
      runDomain({
        notFoundCode: 'EMAIL_MESSAGE_NOT_FOUND',
        run: () => this.email.getMessage(ctx.userId, input.messageId),
      }),
      this.emailTextMasking(ctx.userId),
    ]);
    return serializeMessageDetail(message, masking);
  }

  async usageSummary(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    const days = parseUsageDays(args);
    const summary = await runDomain({
      run: () => this.usage.getUsage({ userId: ctx.userId, days }),
    });
    return toJsonObject(summary);
  }

  async proposalList(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    this.assertPilotAvailable();
    const input = PROPOSAL_LIST_INPUT.parse(args);
    const [views, masking] = await Promise.all([
      runDomain({
        notFoundCode: 'EMAIL_PRODUCT_PROPOSAL_NOT_FOUND',
        conflictCode: 'EMAIL_PRODUCT_PROPOSAL_CONFLICT',
        run: () => this.proposals.list(ctx.userId, input.status),
      }),
      this.emailTextMasking(ctx.userId),
    ]);
    return {
      proposals: views.map((view) => serializeProposalView(view, masking)),
    };
  }

  async sampleImportStatus(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    this.assertPilotAvailable();
    const input = SAMPLE_IMPORT_STATUS_INPUT.parse(args);
    const job = await runDomain({
      notFoundCode: 'EMAIL_SAMPLE_IMPORT_NOT_FOUND',
      run: () => this.sampleImport.getForUser(ctx.userId, input.jobId),
    });
    return toJsonObject(job);
  }

  async connectLink(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    const input = CONNECT_INPUT.parse(args);
    const authorizationUrl = await runDomain({
      run: () =>
        Promise.resolve(
          this.email.createAuthorizationUrl({
            userId: ctx.userId,
            period: input.period,
            senderFilter: input.senderFilter,
          }),
        ),
    });
    return { authorizationUrl };
  }

  async datasetSummary(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    EMPTY_INPUT.parse(args);
    const summary = await runDomain({
      run: () => this.evidence.datasetSummary(ctx.userId),
    });
    return toJsonObject(summary);
  }

  connectionDiagnostics(
    _ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    EMPTY_INPUT.parse(args);
    return Promise.resolve(toJsonObject(this.email.oauthDiagnostics()));
  }

  async syncEmail(ctx: AiExecutionContext, args: unknown): Promise<JsonObject> {
    EMPTY_INPUT.parse(args);
    const syncResult = await runDomain({
      run: () => this.sync.syncForUser(ctx.userId),
    });
    return toJsonObject(syncResult);
  }

  async syncBhd(ctx: AiExecutionContext, args: unknown): Promise<JsonObject> {
    this.assertPilotAvailable();
    const input = SYNC_BHD_INPUT.parse(args);
    const scopedSyncResult = await runDomain({
      run: () =>
        this.sync.syncScopedBhdForUser(ctx.userId, {
          dateFrom: new Date(input.dateFrom),
          dateTo: new Date(input.dateTo),
          maxMessages: input.maxMessages,
          pageToken: input.pageToken,
        }),
    });
    return toJsonObject(scopedSyncResult);
  }

  async sampleImportStart(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    this.assertPilotAvailable();
    const input = SAMPLE_IMPORT_INPUT.parse(args);
    const job = await runDomain({
      run: () =>
        this.sampleImport.start({
          userId: ctx.userId,
          dryRun: input.dryRun,
          selection: {
            messageIds: input.selection.messageIds,
            sender: input.selection.sender,
            dateFrom: input.selection.dateFrom
              ? new Date(input.selection.dateFrom)
              : undefined,
            dateTo: input.selection.dateTo
              ? new Date(input.selection.dateTo)
              : undefined,
          },
        }),
    });
    return toJsonObject(job);
  }

  async proposalDiscover(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    this.assertPilotAvailable();
    const input = PROPOSAL_DISCOVER_INPUT.parse(args);
    const [view, masking] = await Promise.all([
      runDomain({
        notFoundCode: 'EMAIL_PRODUCT_PROPOSAL_NOT_FOUND',
        conflictCode: 'EMAIL_PRODUCT_PROPOSAL_CONFLICT',
        run: () =>
          this.proposals.discover({
            userId: ctx.userId,
            messageIds: input.messageIds,
            limit: input.limit,
          }),
      }),
      this.emailTextMasking(ctx.userId),
    ]);
    return serializeProposalDiscovery(view, masking);
  }

  async proposalUpdate(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    this.assertPilotAvailable();
    const input = PROPOSAL_UPDATE_INPUT.parse(args);
    const proposalId = input.proposalId;
    const patch = proposalPatchOf(input);
    const [view, masking] = await Promise.all([
      runDomain({
        notFoundCode: 'EMAIL_PRODUCT_PROPOSAL_NOT_FOUND',
        conflictCode: 'EMAIL_PRODUCT_PROPOSAL_CONFLICT',
        run: () => this.proposals.update(ctx.userId, proposalId, patch),
      }),
      this.emailTextMasking(ctx.userId),
    ]);
    return serializeProposalView(view, masking);
  }

  async proposalApprove(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    this.assertPilotAvailable();
    const input = PROPOSAL_APPROVE_INPUT.parse(args);
    const [view, masking] = await Promise.all([
      runDomain({
        notFoundCode: 'EMAIL_PRODUCT_PROPOSAL_NOT_FOUND',
        conflictCode: 'EMAIL_PRODUCT_PROPOSAL_CONFLICT',
        run: () =>
          this.proposals.approve({
            userId: ctx.userId,
            proposalId: input.proposalId,
            productId: input.productId,
          }),
      }),
      this.emailTextMasking(ctx.userId),
    ]);
    return serializeProposalApproval(view, masking);
  }

  async proposalDiscard(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    this.assertPilotAvailable();
    const input = PROPOSAL_DISCARD_INPUT.parse(args);
    const [view, masking] = await Promise.all([
      runDomain({
        notFoundCode: 'EMAIL_PRODUCT_PROPOSAL_NOT_FOUND',
        conflictCode: 'EMAIL_PRODUCT_PROPOSAL_CONFLICT',
        run: () => this.proposals.discard(ctx.userId, input.proposalId),
      }),
      this.emailTextMasking(ctx.userId),
    ]);
    return serializeProposalView(view, masking);
  }

  async proposalEmailOrigin(
    ctx: AiExecutionContext,
    args: JsonObject,
  ): Promise<string | null> {
    const proposalId = args.proposalId;
    if (typeof proposalId !== 'string' || !proposalId) {
      return null;
    }
    const proposalsWithLookup: {
      firstEvidenceMessageId?: (
        userId: string,
        proposalId: string,
      ) => Promise<string | null>;
    } = this.proposals;
    if (typeof proposalsWithLookup.firstEvidenceMessageId !== 'function') {
      return null;
    }
    try {
      return await proposalsWithLookup.firstEvidenceMessageId(
        ctx.userId,
        proposalId,
      );
    } catch (error) {
      if (error instanceof NotFoundException) {
        return null;
      }
      throw error;
    }
  }

  proposalApprovePlan(
    args: JsonObject,
  ): Promise<readonly AiActionPlannedStep[] | null> {
    const input = PROPOSAL_APPROVE_INPUT.parse(args);
    if (input.productId) {
      return Promise.resolve(null);
    }
    return Promise.resolve([
      {
        capabilityId: APPROVE_PROPOSAL_CAPABILITY_ID,
        arguments: { proposalId: input.proposalId },
      },
      {
        capabilityId: FINANCE_PRODUCT_CAPABILITY_ID,
        arguments: { proposalId: input.proposalId },
      },
    ]);
  }

  private async requireProposalView(
    ctx: AiExecutionContext,
    proposalId: string,
  ): Promise<ProposalView> {
    return runDomain({
      notFoundCode: 'EMAIL_PRODUCT_PROPOSAL_NOT_FOUND',
      conflictCode: 'EMAIL_PRODUCT_PROPOSAL_CONFLICT',
      run: () => this.proposals.get(ctx.userId, proposalId),
    });
  }

  syncPreview(args: unknown): Promise<AiActionPreview> {
    return previewResult(() => {
      EMPTY_INPUT.parse(args);
      return {
        summary:
          'Se sincroniza el correo de Gmail y pueden aparecer mensajes, propuestas o movimientos pendientes',
        total: 1,
        examples: [
          { label: 'Correo de Gmail', detail: 'Sincronización completa' },
        ],
        warnings: [EMAIL_SYNC_WARNING],
      };
    });
  }

  syncBhdPreview(args: unknown): Promise<AiActionPreview> {
    return previewResult(() => {
      this.assertPilotAvailable();
      const input = SYNC_BHD_INPUT.parse(args);
      return {
        summary: `Se sincroniza el correo de BHD entre ${input.dateFrom} y ${input.dateTo} (hasta ${input.maxMessages} mensajes)`,
        total: input.maxMessages,
        examples: [
          {
            label: 'Ventana de BHD',
            detail: `${input.dateFrom} → ${input.dateTo}`,
          },
        ],
        warnings: [
          'Operación de piloto: solo importa correos de BHD y puede crear movimientos o propuestas pendientes.',
        ],
      };
    });
  }

  sampleImportPreview(args: unknown): Promise<AiActionPreview> {
    return previewResult(() => {
      this.assertPilotAvailable();
      const input = SAMPLE_IMPORT_INPUT.parse(args);
      const ids = input.selection.messageIds;
      const selectionSummary = ids
        ? `${ids.length} correos elegidos por id`
        : `correos de ${input.selection.sender} entre ${input.selection.dateFrom} y ${input.selection.dateTo}`;
      const actionVerb = input.dryRun ? 'Se revisan' : 'Se importan';
      return {
        summary: `${actionVerb} ${selectionSummary}`,
        total: ids?.length ?? 1,
        examples: [],
        warnings: input.dryRun
          ? ['No guarda cambios ni crea movimientos.']
          : [
              'Al ejecutar puede crear movimientos o propuestas pendientes y consumir presupuesto de IA.',
            ],
      };
    });
  }

  proposalDiscoverPreview(args: unknown): Promise<AiActionPreview> {
    return previewResult(() => {
      this.assertPilotAvailable();
      const input = PROPOSAL_DISCOVER_INPUT.parse(args);
      const limit = input.limit ?? MAX_DISCOVERY_LIMIT;
      return {
        summary: `Se buscan propuestas de producto en hasta ${limit} correos procesados`,
        total: limit,
        examples: [
          { label: 'Correos procesados', detail: `Hasta ${limit} señales` },
        ],
        warnings: [DISCOVER_WARNING],
      };
    });
  }

  async proposalUpdatePreview(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<AiActionPreview> {
    this.assertPilotAvailable();
    const input = PROPOSAL_UPDATE_INPUT.parse(args);
    const view = await this.requireProposalView(ctx, input.proposalId);
    const patch = proposalPatchOf(input);
    const kind = productKindLabel(view.productType);
    const name = patch.name ?? view.draft.name;
    const lastFour = patch.lastFour ?? view.draft.lastFour;
    return {
      summary: `Se actualiza la ${kind} ${name} de ${view.draft.institution.name}: ${describePatchFields(patch)}`,
      total: 1,
      examples: [
        {
          label: name,
          detail: `${productKindTitle(view.productType)} en ${view.draft.institution.name}${productLastFour(lastFour)}`,
        },
      ],
      warnings: [],
    };
  }

  async proposalApprovePreview(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<AiActionPreview> {
    this.assertPilotAvailable();
    const input = PROPOSAL_APPROVE_INPUT.parse(args);
    const view = await this.requireProposalView(ctx, input.proposalId);
    const kind = productKindLabel(view.productType);
    const example = proposalExample(view);
    if (input.productId) {
      return {
        summary: `Se aprueba la ${kind} ${view.draft.name} y se vincula al producto indicado`,
        total: 1,
        examples: [example],
        warnings: [IRREVERSIBLE_APPROVE_WARNING],
      };
    }
    return {
      summary: `Se crea la ${kind} ${view.draft.name} en ${view.draft.institution.name} al aprobar la propuesta`,
      total: 1,
      examples: [example],
      warnings: [IRREVERSIBLE_APPROVE_WARNING],
    };
  }

  async proposalDiscardPreview(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<AiActionPreview> {
    this.assertPilotAvailable();
    const input = PROPOSAL_DISCARD_INPUT.parse(args);
    const view = await this.requireProposalView(ctx, input.proposalId);
    const kind = productKindLabel(view.productType);
    return {
      summary: `Se descarta la propuesta de ${kind} ${view.draft.name} de ${view.draft.institution.name}`,
      total: 1,
      examples: [proposalExample(view)],
      warnings: [IRREVERSIBLE_DISCARD_WARNING],
    };
  }
}
