import { BadRequestException } from '@nestjs/common';
import type {
  EmailProductProposalCatalogPort,
  EmailProductProposalDraft,
  SignalConsumer,
  SignalImportPreview,
} from '@personal-os/contracts';
import type { PrismaService } from '@personal-os/database';
import type { AiSignalConsumerRegistry } from '../signals/ai-signal-consumer.registry';
import type { EmailProductProposalCatalogRegistry } from './email-product-proposal-catalog.registry';
import type { DetectedEmailProductProposal } from './email-product-proposal-detector';
import { detectFundEmailProductProposal } from './email-product-proposal-fund-detector';
import { detectEmailProductProposal } from './email-product-proposal-detection';
import { MAX_DISCOVERY_LIMIT } from './email-product-proposals.constants';
import {
  EmailProductProposalSignalSearch,
  type DiscoverySignalRow,
} from './email-product-proposals.signal-search';
import {
  isProductTargetReview,
  toRoutedSignal,
} from './email-product-proposals.signals';
import { readTransaction } from './email-product-proposals.transaction';
import type { ProposalDiscoverySummary } from './email-product-proposals.types';

type DiscoveryTally = Omit<
  ProposalDiscoverySummary,
  'scanned' | 'limit' | 'limitReached'
>;

type DiscoveryTallyKey = keyof DiscoveryTally;

type EmailProductProposalDiscoveryDependencies = {
  prisma: PrismaService;
  consumers: AiSignalConsumerRegistry;
  catalogs: EmailProductProposalCatalogRegistry;
};

/** Encuentra productos bancarios en señales de revisión y guarda su propuesta. */
export class EmailProductProposalDiscovery {
  private readonly prisma: PrismaService;
  private readonly consumers: AiSignalConsumerRegistry;
  private readonly catalogs: EmailProductProposalCatalogRegistry;
  private readonly signalSearch: EmailProductProposalSignalSearch;

  constructor({
    prisma,
    consumers,
    catalogs,
  }: EmailProductProposalDiscoveryDependencies) {
    this.prisma = prisma;
    this.consumers = consumers;
    this.catalogs = catalogs;
    this.signalSearch = new EmailProductProposalSignalSearch(prisma);
  }

  async run({
    userId,
    messageIds,
    limit,
  }: {
    userId: string;
    messageIds?: readonly string[];
    limit: number;
  }): Promise<ProposalDiscoverySummary> {
    if (limit < 1 || limit > MAX_DISCOVERY_LIMIT) {
      throw new BadRequestException(
        `limit debe estar entre 1 y ${MAX_DISCOVERY_LIMIT}`,
      );
    }
    const ids = messageIds ? [...new Set(messageIds)] : undefined;
    if (ids && (!ids.length || ids.length > MAX_DISCOVERY_LIMIT)) {
      throw new BadRequestException(
        `messageIds debe contener entre 1 y ${MAX_DISCOVERY_LIMIT} ids únicos`,
      );
    }
    const finance = this.consumers.get('FINANCE');
    const catalog = this.catalogs.get();
    const catalogEntries = await catalog.listInstitutionCatalog();
    const rows = await this.signalSearch.findCandidates({
      userId,
      ids,
      limit,
      catalog: catalogEntries,
    });
    const tally = emptyTally();
    for (const row of rows) {
      const rowTally = await this.proposeFromSignal({
        row,
        userId,
        finance,
        catalog,
        catalogEntries,
      });
      addTally(tally, rowTally);
    }
    return {
      scanned: rows.length,
      limit,
      limitReached: rows.length === limit,
      ...tally,
    };
  }

  private async proposeFromSignal({
    row,
    userId,
    finance,
    catalog,
    catalogEntries,
  }: {
    row: DiscoverySignalRow;
    userId: string;
    finance: SignalConsumer;
    catalog: EmailProductProposalCatalogPort;
    catalogEntries: Awaited<
      ReturnType<EmailProductProposalCatalogPort['listInstitutionCatalog']>
    >;
  }): Promise<DiscoveryTally> {
    const tally = emptyTally();
    const message = row.emailMessage;
    const body = message.content?.sanitizedBody;
    if (!body) {
      tally.ignored = 1;
      return tally;
    }
    const preview = await finance.preview?.(toRoutedSignal(row));
    if (!isProductTargetPreview(preview)) {
      tally.ignored = 1;
      return tally;
    }
    const transaction = readTransaction(row.payload);
    const input = {
      fromDomain: message.fromDomain,
      subject: message.subject,
      body,
      ...transaction,
    };
    const detections = detectEmailProductProposal(input, catalogEntries);
    if (isFundAccountMissingReview(preview)) {
      detections.push(
        ...detectFundEmailProductProposal(
          {
            ...input,
            userInstitutions: await catalog.listInstitutions(userId),
          },
          catalogEntries,
        ),
      );
    }
    if (!detections.length) {
      tally.ignored = 1;
      return tally;
    }
    for (const detection of detections) {
      const tallyKeys = await this.recordDetection({
        userId,
        messageId: message.id,
        detection,
        catalog,
      });
      for (const tallyKey of tallyKeys) {
        tally[tallyKey] += 1;
      }
    }
    return tally;
  }

  private async recordDetection({
    userId,
    messageId,
    detection,
    catalog,
  }: {
    userId: string;
    messageId: string;
    detection: DetectedEmailProductProposal;
    catalog: EmailProductProposalCatalogPort;
  }): Promise<DiscoveryTallyKey[]> {
    const draft: EmailProductProposalDraft = {
      productType: detection.productType,
      name: detection.name,
      lastFour: detection.lastFour,
      currency: detection.currency,
      accountType: detection.accountType,
      cardType: detection.cardType,
      network: detection.network,
      accountId: null,
      institution: detection.institution,
      accountNumberCiphertext: null,
      accountNumberHash: null,
    };
    const deduplicationKey =
      detection.deduplicationKey ??
      [
        detection.institution.domain,
        detection.productType,
        detection.lastFour,
      ].join(':');
    const previousProposal =
      await this.prisma.aiEmailProductProposal.findUnique({
        where: { userId_deduplicationKey: { userId, deduplicationKey } },
        select: { id: true, status: true },
      });
    if (previousProposal?.status === 'DISCARDED') {
      return ['ignored'];
    }
    // Si ya hay propuesta para este producto, la evidencia se sigue sumando
    // aunque el producto exista; el listado la marca para vincularlo mientras
    // siga pendiente.
    if (!previousProposal) {
      const existing = await catalog.findExisting(userId, draft);
      if (existing) {
        return [existing.ambiguous ? 'ambiguous' : 'alreadyExists'];
      }
    }
    const proposal = await this.prisma.aiEmailProductProposal.upsert({
      where: { userId_deduplicationKey: { userId, deduplicationKey } },
      create: {
        userId,
        productType: detection.productType,
        deduplicationKey,
        draft,
      },
      update: {},
      select: { id: true },
    });
    const inserted =
      await this.prisma.aiEmailProductProposalEvidence.createMany({
        data: [
          {
            userId,
            proposalId: proposal.id,
            messageId,
            evidence: detection.evidence,
          },
        ],
        skipDuplicates: true,
      });
    if (inserted.count === 0) {
      return [];
    }
    return previousProposal ? ['evidenceAdded'] : ['created', 'evidenceAdded'];
  }
}

function isProductTargetPreview(
  preview: SignalImportPreview | undefined,
): boolean {
  if (!preview) {
    return false;
  }
  if (preview.outcome !== 'REVIEW_REQUIRED') {
    return false;
  }
  return isProductTargetReview(preview.reviewReasons ?? [preview.reason ?? '']);
}

function isFundAccountMissingReview(
  preview: SignalImportPreview | undefined,
): boolean {
  if (!preview) {
    return false;
  }
  const reasons = preview.reviewReasons ?? [preview.reason ?? ''];
  return reasons.includes('TRANSFER_FUND_ACCOUNT_NOT_FOUND');
}

function emptyTally(): DiscoveryTally {
  return {
    created: 0,
    evidenceAdded: 0,
    ignored: 0,
    alreadyExists: 0,
    ambiguous: 0,
  };
}

function addTally(target: DiscoveryTally, delta: DiscoveryTally): void {
  target.created += delta.created;
  target.evidenceAdded += delta.evidenceAdded;
  target.ignored += delta.ignored;
  target.alreadyExists += delta.alreadyExists;
  target.ambiguous += delta.ambiguous;
}
