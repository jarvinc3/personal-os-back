import type { ManualTransactionType } from '../../shared/domain/transaction-status';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { OPERATION_LEG_ROLE } from '../../shared/domain/transfer';
import { clampPageLimit, toCursorPage } from '@personal-os/core';
import { LogoService } from '@personal-os/logos';
import { LEDGER_QUERY_REPOSITORY } from '../../shared/application/tokens';
import {
  decimalToNullableString,
  decimalToString,
} from '../../shared/domain/mappers';
import type {
  FinTxStatus,
  ListTransactionsQuery,
} from './commands/ledger.commands';
import {
  mapLedgerTransaction,
  mapLogicalTransaction,
  mapOperation,
} from './ledger-mappers';
import type { LedgerQueryRepositoryPort } from './ports/ledger-query.repository.port';
import type { LedgerTransactionRow } from './ports/ledger.repository.port';

function findCounterpart(
  tx: LedgerTransactionRow,
  legs: readonly LedgerTransactionRow[],
): LedgerTransactionRow | null {
  const others = legs.filter((leg) => leg.id !== tx.id);
  if (tx.legRole === OPERATION_LEG_ROLE.SOURCE) {
    return (
      others.find((leg) => leg.legRole === OPERATION_LEG_ROLE.DESTINATION) ??
      others[0] ??
      null
    );
  }
  if (tx.legRole === OPERATION_LEG_ROLE.DESTINATION) {
    return (
      others.find((leg) => leg.legRole === OPERATION_LEG_ROLE.SOURCE) ??
      others[0] ??
      null
    );
  }
  let oppositeType: string | null = null;
  if (tx.type === 'DEBIT') {
    oppositeType = 'CREDIT';
  } else if (tx.type === 'CREDIT') {
    oppositeType = 'DEBIT';
  }
  if (oppositeType) {
    return others.find((leg) => leg.type === oppositeType) ?? others[0] ?? null;
  }
  return others[0] ?? null;
}

/**
 * Read-only ledger queries for HTTP and façade consumers.
 */
@Injectable()
export class LedgerQueryService {
  constructor(
    @Inject(LEDGER_QUERY_REPOSITORY)
    private readonly repo: LedgerQueryRepositoryPort,
    private readonly logos: LogoService,
  ) {}

  async listTransactions(userId: string, query: ListTransactionsQuery) {
    const rows = await this.repo.findTransactions(userId, query);
    const page = toCursorPage(rows, clampPageLimit(query.limit), (row) =>
      row.transactionDate.toISOString(),
    );
    if (!query.groupOperations) {
      return {
        ...page,
        items: page.items.map((item) =>
          mapLogicalTransaction(item, undefined, this.logos),
        ),
      };
    }
    return {
      ...page,
      items: await this.mapPageWithOperations(userId, page.items),
    };
  }

  private async mapPageWithOperations(
    userId: string,
    items: LedgerTransactionRow[],
  ) {
    const transferGroupIds = [
      ...new Set(
        items
          .map((item) => item.transferGroupId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const legs = await this.repo.findTransactionsByTransferGroupIds(
      userId,
      transferGroupIds,
    );
    const legsByGroup = new Map<string, LedgerTransactionRow[]>();
    for (const leg of legs) {
      if (!leg.transferGroupId) {
        continue;
      }
      const groupLegs = legsByGroup.get(leg.transferGroupId) ?? [];
      groupLegs.push(leg);
      legsByGroup.set(leg.transferGroupId, groupLegs);
    }
    return items.map((item) =>
      item.transferGroupId
        ? mapOperation(
            legsByGroup.get(item.transferGroupId) ?? [item],
            this.logos,
          )
        : mapLedgerTransaction(item, this.logos),
    );
  }

  async getTransaction(userId: string, id: string) {
    const tx = await this.repo.findTransactionById(id, userId);
    if (!tx) {
      throw new NotFoundException('Transacción no encontrada');
    }
    if (!tx.transferGroupId) {
      return mapLogicalTransaction(tx, undefined, this.logos);
    }
    const legs = await this.repo.findTransactionsByTransferGroupId(
      tx.transferGroupId,
      userId,
    );
    const counterpart = findCounterpart(tx, legs);
    return mapLogicalTransaction(tx, counterpart, this.logos);
  }

  /**
   * Movements with the same shape as `getTransaction`, in batch and without
   * throwing: a missing or foreign id is simply absent from the map.
   */
  async lookupTransactions(userId: string, ids: readonly string[]) {
    const rows = await this.repo.findTransactionsByIds(userId, ids);
    const transferGroupIds = [
      ...new Set(
        rows.flatMap((row) =>
          row.transferGroupId ? [row.transferGroupId] : [],
        ),
      ),
    ];
    const legs = await this.repo.findTransactionsByTransferGroupIds(
      userId,
      transferGroupIds,
    );
    const legsByGroup = new Map<string, LedgerTransactionRow[]>();
    for (const leg of legs) {
      if (!leg.transferGroupId) {
        continue;
      }
      const groupLegs = legsByGroup.get(leg.transferGroupId) ?? [];
      groupLegs.push(leg);
      legsByGroup.set(leg.transferGroupId, groupLegs);
    }
    return new Map(
      rows.map((row) => [
        row.id,
        mapLogicalTransaction(
          row,
          row.transferGroupId
            ? findCounterpart(
                row,
                legsByGroup.get(row.transferGroupId) ?? [row],
              )
            : undefined,
          this.logos,
        ),
      ]),
    );
  }

  /**
   * Las dos patas de una transferencia o pago de tarjeta, por el id de una de
   * ellas, con lo que la vista previa y el deshacer del agente necesitan.
   */
  async getOperationLegs(userId: string, legId: string) {
    const leg = await this.repo.findTransactionById(legId, userId);
    if (!leg) {
      throw new NotFoundException('Transacción no encontrada');
    }
    if (!leg.transferGroupId) {
      return null;
    }
    const legs = await this.repo.findTransactionsByTransferGroupId(
      leg.transferGroupId,
      userId,
    );
    return {
      transferGroupId: leg.transferGroupId,
      legs: legs.map((row) => ({
        id: row.id,
        type: row.type,
        legRole: row.legRole ?? null,
        accountId: row.accountId,
        cardId: row.cardId,
        accountName: row.account?.name ?? null,
        cardName: row.card?.name ?? null,
        amount: decimalToString(row.amount),
        currency: row.currency,
        exchangeRate: decimalToNullableString(row.exchangeRate),
        categoryId: row.categoryId,
        status: row.status,
        transactionDate: row.transactionDate.toISOString(),
        description: row.description,
        notes: row.notes,
      })),
    };
  }

  findTransactionByImportReference(importReference: string, userId: string) {
    return this.repo.findTransactionByImportReference(importReference, userId);
  }

  findTransactionByExternalReference(userId: string, reference: string) {
    return this.repo.findTransactionByExternalReference(userId, reference);
  }

  findTransactionsByExternalReference(userId: string, reference: string) {
    return this.repo.findTransactionsByExternalReference(userId, reference);
  }

  findReverseCandidates(
    userId: string,
    params: {
      amount: number;
      currency: string;
      merchant: string | null;
      aroundDate: Date;
      statuses?: FinTxStatus[];
    },
  ) {
    return this.repo.findCandidatesForReverse(userId, params);
  }

  findReverseCandidatesByCard(
    userId: string,
    params: {
      amount: number;
      currency: string;
      cardId: string;
      accountId: string | null;
      from: Date;
      to: Date;
      statuses?: FinTxStatus[];
    },
  ) {
    return this.repo.findReverseCandidatesByCard(userId, params);
  }

  findImportedTransactionByEmailMessageId(userId: string, messageId: string) {
    return this.repo.findImportedTransactionByEmailMessageId(userId, messageId);
  }

  findLinkedRefundTotal(params: {
    userId: string;
    originalId: string;
    currency: string;
  }) {
    return this.repo.findLinkedRefundTotal(params);
  }

  findDedupeCandidate(
    userId: string,
    params: {
      externalReference: string | null;
      accountId?: string | null;
      cardId?: string | null;
      amount: number;
      currency: string;
      type: ManualTransactionType;
      merchant: string | null;
      transactionDate: Date;
    },
  ) {
    return this.repo.findDedupeCandidate(userId, params);
  }

  findPossibleDuplicate(
    userId: string,
    params: {
      accountId?: string | null;
      cardId?: string | null;
      amount: number;
      currency: string;
      type: ManualTransactionType;
      transactionDate: Date;
    },
  ) {
    return this.repo.findPossibleDuplicate(userId, params);
  }

  findLatestCategoryIdByMerchant(userId: string, merchant: string) {
    return this.repo.findLatestCategoryIdByMerchant(userId, merchant);
  }
}
