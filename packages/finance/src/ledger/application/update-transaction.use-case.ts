import type { DomainEventRelay } from '@personal-os/contracts';
import { DOMAIN_EVENT_RELAY } from '@personal-os/contracts';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MerchantsService } from '../../merchants/application/merchants.service';
import { ResolveAmountsUseCase } from '../../fx/application/resolve-amounts.use-case';
import { ResolveUserBaseCurrencyUseCase } from '../../fx/application/resolve-user-base-currency';
import {
  LEDGER_WRITE_REPOSITORY,
  LEDGER_QUERY_REPOSITORY,
} from '../../shared/application/tokens';
import { FinanceOwnershipService } from '../../shared/application/finance-ownership.service';
import { decimalToString } from '../../shared/domain/mappers';
import { normalizeCurrencyCode } from '../../shared/domain/money';
import { transactionEditBlock } from '../../shared/domain/transaction-edit-policy';
import type { FinTransactionStatusValue } from '../../shared/domain/transaction-status';
import type {
  FinTxType,
  TransactionUpdateFields,
  UpdateTransactionCommand,
} from './commands/ledger.commands';
import { mapLedgerTransaction } from './ledger-mappers';
import type { LedgerWriteRepositoryPort } from './ports/ledger-write.repository.port';
import type { LedgerQueryRepositoryPort } from './ports/ledger-query.repository.port';
import type { LedgerTransactionRow } from './ports/ledger.repository.port';
import { resolveLedgerCurrencyForTarget } from './resolve-ledger-currency';

@Injectable()
export class UpdateTransactionUseCase {
  constructor(
    @Inject(LEDGER_WRITE_REPOSITORY)
    private readonly repo: LedgerWriteRepositoryPort,
    @Inject(LEDGER_QUERY_REPOSITORY)
    private readonly query: LedgerQueryRepositoryPort,
    private readonly resolveAmounts: ResolveAmountsUseCase,
    private readonly baseCurrency: ResolveUserBaseCurrencyUseCase,
    @Inject(DOMAIN_EVENT_RELAY)
    private readonly relay: DomainEventRelay,
    private readonly ownership: FinanceOwnershipService,
    private readonly merchants: MerchantsService,
  ) {}

  async execute(userId: string, id: string, command: UpdateTransactionCommand) {
    const existing = await this.query.findTransactionById(id, userId);
    if (!existing) {
      throw new NotFoundException('Transacción no encontrada');
    }
    if (existing.transferGroupId) {
      throw new BadRequestException(
        'Transfer legs cannot be updated individually',
      );
    }

    const editBlock = transactionEditBlock(
      existing.status as FinTransactionStatusValue,
      command,
    );
    if (editBlock) {
      throw new ConflictException(editBlock);
    }

    if (command.categoryId) {
      const category = await this.ownership.assertCategoryVisible(
        userId,
        command.categoryId,
      );
      const categoryUnchanged = command.categoryId === existing.categoryId;
      if (!categoryUnchanged) {
        const nextType: FinTxType =
          command.type ?? (existing.type as FinTxType);
        this.ownership.assertCategoryMatchesTransactionType(category, nextType);
      }
    }

    const data: TransactionUpdateFields = {};

    if (command.type !== undefined) {
      data.type = command.type;
    }
    if (command.accountId !== undefined) {
      data.accountId = command.accountId;
    }
    if (command.cardId !== undefined) {
      data.cardId = command.cardId;
    }
    Object.assign(
      data,
      await this.resolveMerchantUpdate({ userId, existing, command }),
    );
    if (command.description !== undefined) {
      data.description = command.description;
    }
    if (command.notes !== undefined) {
      data.notes = command.notes;
    }
    if (command.transactionDate !== undefined) {
      data.transactionDate = new Date(command.transactionDate);
    }
    if (command.categoryId !== undefined) {
      data.categoryId = command.categoryId;
    }
    if (command.status !== undefined) {
      data.status = command.status;
    }

    const needsFx =
      command.amount !== undefined ||
      command.currency !== undefined ||
      command.transactionDate !== undefined ||
      command.accountId !== undefined ||
      command.cardId !== undefined;

    if (needsFx) {
      const currency = command.currency
        ? normalizeCurrencyCode(command.currency)
        : existing.currency;
      const amount =
        command.amount !== undefined
          ? command.amount
          : Number(decimalToString(existing.amount));
      const accountId =
        command.accountId !== undefined
          ? (command.accountId ?? undefined)
          : (existing.accountId ?? undefined);
      const cardId =
        command.cardId !== undefined
          ? (command.cardId ?? undefined)
          : (existing.cardId ?? undefined);
      const transactionDate =
        command.transactionDate !== undefined
          ? new Date(command.transactionDate)
          : existing.transactionDate;

      const ledgerCurrency = await resolveLedgerCurrencyForTarget(
        this.query,
        userId,
        accountId,
        cardId,
        currency,
      );
      const baseCurrency = await this.baseCurrency.execute(userId);
      const amounts = await this.resolveAmounts.execute({
        amount,
        currency,
        ledgerCurrency,
        baseCurrency,
        transactionDate,
      });
      data.amount = amounts.amount;
      data.currency = amounts.currency;
      data.ledgerAmount = amounts.ledgerAmount;
      data.ledgerCurrency = amounts.ledgerCurrency;
      data.amountBaseCurrency = amounts.amountBaseCurrency;
      data.exchangeRate = amounts.exchangeRate;
    }

    const updated = await this.repo.updateTransaction(userId, id, data);
    if (!updated) {
      throw new NotFoundException('Transacción no encontrada');
    }
    await this.confirmManualCategory({
      userId,
      merchantId:
        data.merchantId !== undefined
          ? (data.merchantId ?? null)
          : (existing.merchantId ?? null),
      categoryId: command.categoryId,
    });
    void this.relay.wake();
    return mapLedgerTransaction(updated.transaction);
  }

  private async resolveMerchantUpdate(input: {
    userId: string;
    existing: LedgerTransactionRow;
    command: UpdateTransactionCommand;
  }): Promise<Pick<TransactionUpdateFields, 'merchant' | 'merchantId'>> {
    const { userId, existing, command } = input;
    if (command.merchant !== undefined) {
      const resolved = command.merchant
        ? await this.merchants.resolveTyped({
            userId,
            rawName: command.merchant,
            categoryId: command.categoryId ?? existing.categoryId,
            transactionType: command.type ?? (existing.type as FinTxType),
          })
        : null;
      return {
        merchant: command.merchant,
        merchantId: resolved?.id ?? null,
      };
    }
    if (command.type === undefined || !existing.merchant) {
      return {};
    }
    const resolved = await this.merchants.resolveTyped({
      userId,
      rawName: existing.merchant,
      categoryId: command.categoryId ?? existing.categoryId,
      transactionType: command.type,
    });
    return { merchantId: resolved?.id ?? null };
  }

  private async confirmManualCategory({
    userId,
    merchantId,
    categoryId,
  }: {
    userId: string;
    merchantId: string | null;
    categoryId: string | null | undefined;
  }): Promise<void> {
    if (categoryId === undefined || categoryId === null || !merchantId) {
      return;
    }
    await this.merchants.confirmManualCategory({
      userId,
      merchantId,
      categoryId,
    });
  }
}
