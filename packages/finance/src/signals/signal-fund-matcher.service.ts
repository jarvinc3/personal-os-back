import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  isInstitutionCatalogSubtype,
  type InstitutionCatalogEntry,
} from '@personal-os/contracts';
import { PrismaService } from '@personal-os/database';
import { CatalogService } from '../catalog/application/catalog.service';
import { institutionCatalogApiType } from '../catalog/domain/institution-catalog';
import type { SignalCandidate, SignalPayload } from './signal-import-payload';
import {
  matchInvestmentFund,
  resolveFundTransferDirection,
  type FundAccountCandidate,
  type FundInstitutionCandidate,
  type FundMatch,
  type FundTransferDirection,
} from './signal-fund-match';

export type ResolvedFundEmail = {
  text: string;
  match: FundMatch;
  direction: FundTransferDirection | null;
};

type FinAccountRows = {
  finAccount: {
    findMany: (args: {
      where: Record<string, unknown>;
      select: Record<string, unknown>;
    }) => Promise<FundAccountCandidate[]>;
  };
};

/**
 * Reúne el catálogo, las instituciones de inversión del dueño y sus cuentas de
 * inversión para reconocer aportes y retiros de fondos en un correo.
 */
@Injectable()
export class SignalFundMatcher {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(CatalogService)
    private readonly catalog?: Pick<CatalogService, 'listInstitutionCatalog'>,
  ) {}

  async detect({
    userId,
    payload,
    candidate,
  }: {
    userId: string;
    payload: SignalPayload;
    candidate: SignalCandidate;
  }): Promise<ResolvedFundEmail | null> {
    const text = fundText(payload.emailSubject, candidate);
    if (!text.trim()) {
      return null;
    }
    const [catalog, accounts] = await Promise.all([
      this.loadCatalog(),
      this.loadInvestmentAccounts(userId),
    ]);
    const institutions = await this.loadInstitutions(userId, accounts);
    const match = matchInvestmentFund({
      text,
      catalog,
      institutions,
      accounts,
    });
    if (!match.matched) {
      return null;
    }
    return {
      text,
      match,
      direction: resolveFundTransferDirection({ candidate, text }),
    };
  }

  private async loadCatalog(): Promise<readonly InstitutionCatalogEntry[]> {
    if (this.catalog) {
      return this.catalog.listInstitutionCatalog();
    }
    const delegate = readDelegate<{
      findMany: (args: object) => Promise<Array<Record<string, unknown>>>;
    }>(this.prisma, 'finInstitutionCatalog');
    if (!delegate) {
      return [];
    }
    const rows = await delegate.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map((row) => catalogEntryFromRow(row));
  }

  private async loadInvestmentAccounts(
    userId: string,
  ): Promise<FundAccountCandidate[]> {
    const delegate = readDelegate<FinAccountRows['finAccount']>(
      this.prisma,
      'finAccount',
    );
    if (!delegate) {
      return [];
    }
    const rows = await delegate.findMany({
      where: { userId, isActive: true, type: 'INVESTMENT' },
      select: {
        id: true,
        name: true,
        currency: true,
        type: true,
        institutionId: true,
        institutionRef: {
          select: {
            id: true,
            name: true,
            shortName: true,
            type: true,
            domain: true,
            country: true,
          },
        },
      },
    });
    return rows.filter(
      (row) => row.type === undefined || row.type === 'INVESTMENT',
    );
  }

  private async loadInstitutions(
    userId: string,
    accounts: readonly FundAccountCandidate[],
  ): Promise<FundInstitutionCandidate[]> {
    const byId = new Map<string, FundInstitutionCandidate>();
    const delegate = readDelegate<{
      findMany: (args: object) => Promise<FundInstitutionCandidate[]>;
    }>(this.prisma, 'finInstitution');
    if (delegate) {
      const rows = await delegate.findMany({
        where: { userId, isActive: true },
        select: {
          id: true,
          name: true,
          shortName: true,
          type: true,
          domain: true,
          country: true,
        },
      });
      for (const row of rows) {
        byId.set(row.id, row);
      }
    }
    for (const account of accounts) {
      const institution = account.institutionRef;
      if (institution && !byId.has(institution.id)) {
        byId.set(institution.id, institution);
      }
    }
    return [...byId.values()];
  }
}

function fundText(
  subject: string | undefined,
  candidate: SignalCandidate,
): string {
  return [
    subject,
    candidate.serviceProvider,
    candidate.serviceName,
    candidate.serviceDescription,
    candidate.merchant,
  ]
    .filter((value): value is string => Boolean(value))
    .join('\n');
}

function readDelegate<T>(source: unknown, key: string): T | null {
  if (typeof source !== 'object' || source === null) {
    return null;
  }
  const delegate = (source as Record<string, unknown>)[key];
  if (typeof delegate !== 'object' || delegate === null) {
    return null;
  }
  return delegate as T;
}

function isCatalogType(
  value: string,
): value is InstitutionCatalogEntry['type'] {
  return (
    value === 'bank' ||
    value === 'credit_union' ||
    value === 'digital_wallet' ||
    value === 'broker'
  );
}

function catalogEntryFromRow(
  row: Record<string, unknown>,
): InstitutionCatalogEntry {
  const subtypeValue = stringValue(row.subtype) ?? 'banco';
  const subtype = isInstitutionCatalogSubtype(subtypeValue)
    ? subtypeValue
    : 'banco';
  const rawType = stringValue(row.type);
  const typeValue =
    rawType && isCatalogType(rawType)
      ? rawType
      : institutionCatalogApiType(subtype);
  return {
    id: stringValue(row.id) ?? '',
    name: stringValue(row.name) ?? '',
    shortName: stringValue(row.shortName) ?? '',
    type: typeValue,
    subtype,
    country: stringValue(row.country) ?? 'DO',
    domain: stringValue(row.domain),
    emailDomains: stringArray(row.emailDomains),
    matchAliases: stringArray(row.matchAliases),
    color: stringValue(row.color),
    simvRegistration: stringValue(row.simvRegistration),
    notes: stringValue(row.notes),
    emailSubdomains: row.emailSubdomains !== false,
  };
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}
