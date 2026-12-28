import type { InstitutionCatalogEntry } from '@personal-os/contracts';
import type { Prisma, PrismaService } from '@personal-os/database';
import {
  proposalGenericBankDomainFilters,
  proposalKnownBankDomainFilters,
  resolveProposalInstitution,
  type ProposalBankDomainFilter,
} from './email-product-proposal-banks';

export type DiscoverySignalRow = Prisma.AiSignalGetPayload<{
  include: {
    emailMessage: {
      select: {
        id: true;
        fromDomain: true;
        subject: true;
        receivedAt: true;
        content: { select: { sanitizedBody: true } };
      };
    };
  };
}>;

const GENERIC_BANK_PAGE_SIZE = 200;
const MAX_GENERIC_BANK_SCAN = 1_000;

/** Busca señales candidatas priorizando los bancos conocidos sobre los genéricos. */
export class EmailProductProposalSignalSearch {
  constructor(private readonly prisma: PrismaService) {}

  async findCandidates({
    userId,
    ids,
    limit,
    catalog,
  }: {
    userId: string;
    ids?: readonly string[];
    limit: number;
    catalog: readonly InstitutionCatalogEntry[];
  }): Promise<DiscoverySignalRow[]> {
    // Los bancos conocidos se consultan primero para que ningún otro
    // remitente les quite cupo; los genéricos se validan en memoria.
    const knownRows = await this.findSignalPage({
      where: this.signalWhere({
        userId,
        ids,
        domainFilters: proposalKnownBankDomainFilters(catalog),
      }),
      take: limit,
    });
    if (knownRows.length >= limit) {
      return knownRows.slice(0, limit);
    }
    const genericRows = await this.findGenericBankSignals({
      userId,
      ids,
      limit: limit - knownRows.length,
      excludeIds: new Set(knownRows.map((row) => row.id)),
      catalog,
    });
    return [...knownRows, ...genericRows];
  }

  private signalWhere({
    userId,
    ids,
    domainFilters,
  }: {
    userId: string;
    ids?: readonly string[];
    domainFilters: readonly ProposalBankDomainFilter[];
  }): Prisma.AiSignalWhereInput {
    return {
      userId,
      domain: 'FINANCE',
      sourceType: 'EMAIL_MESSAGE',
      status: 'ROUTED',
      ...(ids ? { sourceId: { in: [...ids] } } : {}),
      OR: [...domainFilters],
      emailMessage: { content: { isNot: null } },
    };
  }

  private findSignalPage({
    where,
    take,
    skip,
  }: {
    where: Prisma.AiSignalWhereInput;
    take: number;
    skip?: number;
  }): Promise<DiscoverySignalRow[]> {
    return this.prisma.aiSignal.findMany({
      where,
      include: {
        emailMessage: {
          select: {
            id: true,
            fromDomain: true,
            subject: true,
            receivedAt: true,
            content: { select: { sanitizedBody: true } },
          },
        },
      },
      orderBy: [{ detectedAt: 'asc' }, { id: 'asc' }],
      ...(skip ? { skip } : {}),
      take,
    });
  }

  private async findGenericBankSignals({
    userId,
    ids,
    limit,
    excludeIds,
    catalog,
  }: {
    userId: string;
    ids?: readonly string[];
    limit: number;
    excludeIds: ReadonlySet<string>;
    catalog: readonly InstitutionCatalogEntry[];
  }): Promise<DiscoverySignalRow[]> {
    const selected: DiscoverySignalRow[] = [];
    const seenIds = new Set(excludeIds);
    const where = this.signalWhere({
      userId,
      ids,
      domainFilters: proposalGenericBankDomainFilters(),
    });
    let scanned = 0;
    let skip = 0;
    while (selected.length < limit && scanned < MAX_GENERIC_BANK_SCAN) {
      const page = await this.findSignalPage({
        where,
        take: Math.min(GENERIC_BANK_PAGE_SIZE, MAX_GENERIC_BANK_SCAN - scanned),
        skip,
      });
      if (!page.length) {
        break;
      }
      let freshRows = 0;
      for (const row of page) {
        if (selected.length >= limit) {
          break;
        }
        if (seenIds.has(row.id)) {
          continue;
        }
        seenIds.add(row.id);
        freshRows += 1;
        if (resolveProposalInstitution(catalog, row.emailMessage.fromDomain)) {
          selected.push(row);
        }
      }
      scanned += page.length;
      if (freshRows === 0 || page.length < GENERIC_BANK_PAGE_SIZE) {
        break;
      }
      skip += page.length;
    }
    return selected;
  }
}
