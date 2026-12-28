import type { ManualTransactionType } from '../../shared/domain/transaction-status';
import type { DomainEventRelay } from '@personal-os/contracts';
import { DOMAIN_EVENT_RELAY } from '@personal-os/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ResolveAmountsUseCase } from '../../fx/application/resolve-amounts.use-case';
import { withRateMetadata } from '../../fx/application/rate-metadata';
import { ResolveUserBaseCurrencyUseCase } from '../../fx/application/resolve-user-base-currency';
import {
  MerchantsService,
  type ResolvedMerchant,
} from '../../merchants/application/merchants.service';
import {
  LEDGER_IMPORT_REPOSITORY,
  LEDGER_QUERY_REPOSITORY,
  LEDGER_WRITE_REPOSITORY,
} from '../../shared/application/tokens';
import { normalizeCurrencyCode } from '../../shared/domain/money';
import {
  OPERATION_LEG_ROLE,
  type OperationLegRole,
} from '../../shared/domain/transfer';
import {
  TRANSFER_STATUS,
  type FinTxStatus,
  type TransferStatus,
} from './commands/ledger.commands';
import type { ImportedTransferOutcome } from './reconcile-transfer-import';
import type { LedgerImportRepositoryPort } from './ports/ledger-import.repository.port';
import type { LedgerQueryRepositoryPort } from './ports/ledger-query.repository.port';
import type { LedgerWriteRepositoryPort } from './ports/ledger-write.repository.port';
import { resolveLedgerCurrencyForTarget } from './resolve-ledger-currency';

function toTransferStatus(status: FinTxStatus): TransferStatus {
  if (
    status === TRANSFER_STATUS.PENDING ||
    status === TRANSFER_STATUS.CONFIRMED
  ) {
    return status;
  }
  return TRANSFER_STATUS.CANCELLED;
}

function withoutTransportFlags(
  data: ImportFinancialMovementInput,
): ImportFinancialMovementInput {
  const movement = { ...data };
  delete movement.categoryFixed;
  delete movement.skipMerchantAi;
  return movement;
}

export type ImportFinancialMovementInput = {
  accountId?: string;
  cardId?: string;
  importReference: string;
  externalReference?: string | null;
  amount: number;
  currency: string;
  merchant: string | null;
  merchantId?: string | null;
  merchantIsPlaceholder?: boolean;
  /** La categoría ya la fijó quien llama (transferencia o reverso). */
  categoryFixed?: boolean;
  /** Una transferencia no dispara enriquecimiento de comercio. */
  skipMerchantAi?: boolean;
  description: string;
  notes?: string | null;
  transactionDate: Date;
  categoryId?: string | null;
  type?: ManualTransactionType;
  transferGroupId?: string | null;
  linkedTransactionId?: string | null;
  sourceEmailMessageId?: string | null;
  legRole?: OperationLegRole | null;
  status: FinTxStatus;
  aiMetadata?: unknown;
};

export type ImportTransferInput = {
  sourceAccountId: string;
  sourceAccountCurrency: string;
  destinationAccountId: string;
  destinationAccountCurrency: string;
  amount: number;
  currency: string;
  transactionDate: Date;
  externalReference: string | null;
  importReference: string;
  aiMetadata: unknown;
  description: string;
  notes: string | null;
  status: TransferStatus;
};

@Injectable()
export class ImportFinancialTransactionUseCase {
  constructor(
    @Inject(LEDGER_IMPORT_REPOSITORY)
    private readonly repo: LedgerImportRepositoryPort,
    @Inject(LEDGER_QUERY_REPOSITORY)
    private readonly query: LedgerQueryRepositoryPort,
    @Inject(LEDGER_WRITE_REPOSITORY)
    private readonly write: LedgerWriteRepositoryPort,
    private readonly resolveAmounts: ResolveAmountsUseCase,
    private readonly baseCurrency: ResolveUserBaseCurrencyUseCase,
    @Inject(DOMAIN_EVENT_RELAY)
    private readonly relay: DomainEventRelay,
    private readonly merchants: MerchantsService,
  ) {}

  async execute(userId: string, data: ImportFinancialMovementInput) {
    const ledgerCurrency = await resolveLedgerCurrencyForTarget(
      this.query,
      userId,
      data.accountId,
      data.cardId,
      data.currency,
    );
    const baseCurrency = await this.baseCurrency.execute(userId);
    const amounts = await this.resolveAmounts.execute({
      amount: data.amount,
      currency: data.currency,
      ledgerCurrency,
      baseCurrency,
      transactionDate: data.transactionDate,
    });

    const merchantAlreadyResolved = data.merchantId !== undefined;
    const resolvedMerchant = merchantAlreadyResolved
      ? null
      : await this.resolveMerchantForImport(userId, data);
    const merchantId = merchantAlreadyResolved
      ? (data.merchantId ?? null)
      : (resolvedMerchant?.id ?? null);
    const finalCategoryId = this.finalCategoryId({ data, resolvedMerchant });

    const movement = withoutTransportFlags(data);
    const created = await this.repo.createImportedTransaction(userId, {
      ...movement,
      aiMetadata: withRateMetadata({ aiMetadata: data.aiMetadata, amounts }),
      merchantId,
      categoryId: finalCategoryId,
      amounts,
    });
    void this.relay.wake();
    return created;
  }

  private async resolveMerchantForImport(
    userId: string,
    data: ImportFinancialMovementInput,
  ): Promise<ResolvedMerchant | null> {
    if (!data.merchant || data.merchantIsPlaceholder) {
      return null;
    }
    return this.merchants.resolve({
      userId,
      rawName: data.merchant,
      categoryId: data.categoryId,
      transactionType: data.type,
      enrich: !data.skipMerchantAi,
    });
  }

  private finalCategoryId({
    data,
    resolvedMerchant,
  }: {
    data: ImportFinancialMovementInput;
    resolvedMerchant: ResolvedMerchant | null;
  }): string | null {
    if (
      data.merchantId !== undefined ||
      data.categoryFixed ||
      data.linkedTransactionId
    ) {
      return data.categoryId ?? null;
    }
    return resolvedMerchant?.categoryId ?? data.categoryId ?? null;
  }

  previewImportedTransfer(
    userId: string,
    incoming: Pick<
      ImportTransferInput,
      | 'sourceAccountId'
      | 'destinationAccountId'
      | 'amount'
      | 'currency'
      | 'transactionDate'
      | 'externalReference'
    >,
  ) {
    return this.write.previewImportedTransfer(userId, {
      fromAccountId: incoming.sourceAccountId,
      toAccountId: incoming.destinationAccountId,
      amount: incoming.amount,
      currency: normalizeCurrencyCode(incoming.currency),
      transactionDate: incoming.transactionDate,
      bankReference: incoming.externalReference,
    });
  }

  async executeImportedTransfer(
    userId: string,
    transfer: ImportTransferInput,
  ): Promise<ImportedTransferOutcome> {
    const baseCurrency = await this.baseCurrency.execute(userId);
    const currency = normalizeCurrencyCode(transfer.currency);
    const fromAmounts = await this.resolveAmounts.execute({
      amount: transfer.amount,
      currency,
      ledgerCurrency: transfer.sourceAccountCurrency,
      baseCurrency,
      transactionDate: transfer.transactionDate,
    });
    const { amounts: toAmounts, estimated } =
      await this.resolveAmounts.resolveTransferDestination({
        sourceAmount: transfer.amount,
        sourceCurrency: currency,
        destinationCurrency: transfer.destinationAccountCurrency,
        baseCurrency,
        transactionDate: transfer.transactionDate,
      });
    const outcome = await this.write.createImportedTransfer({
      userId,
      incoming: {
        fromAccountId: transfer.sourceAccountId,
        toAccountId: transfer.destinationAccountId,
        amount: transfer.amount,
        currency,
        transactionDate: transfer.transactionDate,
        bankReference: transfer.externalReference,
      },
      command: {
        fromAccountId: transfer.sourceAccountId,
        toAccountId: transfer.destinationAccountId,
        amount: transfer.amount,
        currency,
        transactionDate: transfer.transactionDate.toISOString(),
        description: transfer.description,
        notes: transfer.notes ?? undefined,
        status: transfer.status,
        source: 'EMAIL',
        fromImportReference: transfer.importReference,
        externalReference: transfer.externalReference,
        aiMetadata: withRateMetadata({
          aiMetadata: withRateMetadata({
            aiMetadata: transfer.aiMetadata,
            amounts: fromAmounts,
          }),
          amounts: toAmounts,
          scope: 'destination',
        }),
      },
      fromAmounts,
      toAmounts,
      estimated,
    });
    if (outcome.kind === 'created') {
      void this.relay.wake();
    }
    return outcome;
  }

  executeUnpairedTransfer(userId: string, data: ImportFinancialMovementInput) {
    return this.execute(userId, {
      ...data,
      cardId: undefined,
      categoryId: null,
      categoryFixed: true,
      skipMerchantAi: true,
      transferGroupId: data.transferGroupId ?? randomUUID(),
      legRole:
        data.legRole ??
        (data.type === 'CREDIT'
          ? OPERATION_LEG_ROLE.DESTINATION
          : OPERATION_LEG_ROLE.SOURCE),
    });
  }

  async executeAtmWithdrawal(
    userId: string,
    data: ImportFinancialMovementInput & { cashAccountId: string },
  ) {
    const fromLedgerCurrency = await resolveLedgerCurrencyForTarget(
      this.query,
      userId,
      data.accountId,
      data.cardId,
      data.currency,
    );
    const toLedgerCurrency = await resolveLedgerCurrencyForTarget(
      this.query,
      userId,
      data.cashAccountId,
      undefined,
      data.currency,
    );
    const baseCurrency = await this.baseCurrency.execute(userId);
    const fromAmounts = await this.resolveAmounts.execute({
      amount: data.amount,
      currency: data.currency,
      ledgerCurrency: fromLedgerCurrency,
      baseCurrency,
      transactionDate: data.transactionDate,
    });
    const { amounts: toAmounts, estimated } =
      await this.resolveAmounts.resolveTransferDestination({
        sourceAmount: data.amount,
        sourceCurrency: data.currency,
        destinationCurrency: toLedgerCurrency,
        baseCurrency,
        transactionDate: data.transactionDate,
      });
    const created = await this.write.createTransfer({
      userId,
      command: {
        fromAccountId: data.accountId,
        fromCardId: data.cardId,
        toAccountId: data.cashAccountId,
        amount: data.amount,
        currency: data.currency,
        transactionDate: data.transactionDate.toISOString(),
        description: data.description,
        notes: data.notes ?? undefined,
        status: toTransferStatus(data.status),
        source: 'EMAIL',
        fromImportReference: data.importReference,
        aiMetadata: withRateMetadata({
          aiMetadata: withRateMetadata({
            aiMetadata: data.aiMetadata,
            amounts: fromAmounts,
          }),
          amounts: toAmounts,
          scope: 'destination',
        }),
      },
      fromAmounts,
      toAmounts,
      estimated,
    });
    void this.relay.wake();
    return created;
  }

  async completeAtmFromExpense(
    userId: string,
    existingId: string,
    cashAccountId: string,
    data: {
      amount: number;
      currency: string;
      transactionDate: Date;
      description?: string | null;
      notes?: string | null;
      status: FinTxStatus;
    },
  ) {
    const ledgerCurrency = await resolveLedgerCurrencyForTarget(
      this.query,
      userId,
      cashAccountId,
      undefined,
      data.currency,
    );
    const baseCurrency = await this.baseCurrency.execute(userId);
    const amounts = await this.resolveAmounts.execute({
      amount: data.amount,
      currency: data.currency,
      ledgerCurrency,
      baseCurrency,
      transactionDate: data.transactionDate,
    });
    const created = await this.repo.addImportedTransferCounterpart(
      userId,
      existingId,
      {
        accountId: cashAccountId,
        amounts,
        aiMetadata: withRateMetadata({ aiMetadata: undefined, amounts }),
        description: data.description,
        notes: data.notes,
        status: data.status,
      },
    );
    void this.relay.wake();
    return created;
  }

  async pairTransferLegs(userId: string, debitId: string, creditId: string) {
    const created = await this.repo.pairImportedTransferLegs(
      userId,
      debitId,
      creditId,
    );
    void this.relay.wake();
    return created;
  }
}
