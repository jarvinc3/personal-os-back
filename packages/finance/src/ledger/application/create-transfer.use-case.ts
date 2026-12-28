import type { DomainEventRelay } from '@personal-os/contracts';
import { DOMAIN_EVENT_RELAY } from '@personal-os/contracts';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ResolveAmountsUseCase } from '../../fx/application/resolve-amounts.use-case';
import { ResolveUserBaseCurrencyUseCase } from '../../fx/application/resolve-user-base-currency';
import {
  LEDGER_WRITE_REPOSITORY,
  LEDGER_QUERY_REPOSITORY,
} from '../../shared/application/tokens';
import { normalizeCurrencyCode } from '../../shared/domain/money';
import {
  ACCOUNT_NOT_FOUND,
  ACCOUNT_NOT_FOUND_MESSAGE,
  SAME_ACCOUNT,
  SAME_ACCOUNT_MESSAGE,
  TRANSFER_TARGET_NOT_ACCOUNT,
  TRANSFER_TARGET_NOT_ACCOUNT_MESSAGE,
} from '../../shared/domain/transfer';
import type { CreateTransferCommand } from './commands/ledger.commands';
import { mapLedgerTransaction } from './ledger-mappers';
import type { LedgerWriteRepositoryPort } from './ports/ledger-write.repository.port';
import type { LedgerQueryRepositoryPort } from './ports/ledger-query.repository.port';

@Injectable()
export class CreateTransferUseCase {
  constructor(
    @Inject(LEDGER_WRITE_REPOSITORY)
    private readonly repo: LedgerWriteRepositoryPort,
    @Inject(LEDGER_QUERY_REPOSITORY)
    private readonly query: LedgerQueryRepositoryPort,
    private readonly resolveAmounts: ResolveAmountsUseCase,
    private readonly baseCurrency: ResolveUserBaseCurrencyUseCase,
    @Inject(DOMAIN_EVENT_RELAY)
    private readonly relay: DomainEventRelay,
  ) {}

  async execute(userId: string, command: CreateTransferCommand) {
    const baseCurrency = await this.baseCurrency.execute(userId);
    const currency = command.currency
      ? normalizeCurrencyCode(command.currency)
      : baseCurrency;

    if (
      command.fromAccountId &&
      command.toAccountId &&
      command.fromAccountId === command.toAccountId
    ) {
      throw new BadRequestException({
        code: SAME_ACCOUNT,
        message: SAME_ACCOUNT_MESSAGE,
      });
    }

    const fromLedgerCurrency = await this.resolveTargetLedgerCurrency(
      userId,
      command.fromAccountId,
      command.fromCardId,
      currency,
    );
    const toLedgerCurrency = await this.resolveTargetLedgerCurrency(
      userId,
      command.toAccountId,
      undefined,
      currency,
    );

    const fromAmounts = await this.resolveAmounts.execute({
      amount: command.amount,
      currency,
      ledgerCurrency: fromLedgerCurrency,
      baseCurrency,
      transactionDate: new Date(command.transactionDate),
    });
    const { amounts: toAmounts, estimated } =
      await this.resolveAmounts.resolveTransferDestination({
        sourceAmount: command.amount,
        sourceCurrency: currency,
        destinationCurrency: toLedgerCurrency,
        receivedAmount: command.receivedAmount,
        exchangeRate: command.exchangeRate,
        baseCurrency,
        transactionDate: new Date(command.transactionDate),
      });

    const feeAmounts = command.fee
      ? await this.resolveAmounts.execute({
          amount: command.fee.amount,
          currency,
          ledgerCurrency: fromLedgerCurrency,
          baseCurrency,
          transactionDate: new Date(command.transactionDate),
        })
      : undefined;

    const created = await this.repo.createTransfer({
      userId,
      command,
      fromAmounts,
      toAmounts,
      feeAmounts,
      estimated,
    });
    if (!created) {
      throw new NotFoundException('Cuentas de transferencia inválidas');
    }

    void this.relay.wake();
    const goalSuggestion = await this.resolveGoalSuggestion(
      userId,
      command.toAccountId,
    );
    return {
      transferGroupId: created.transferGroupId,
      debit: mapLedgerTransaction(created.debit),
      credit: mapLedgerTransaction(created.credit),
      ...goalSuggestion,
    };
  }

  private async resolveGoalSuggestion(
    userId: string,
    toAccountId: string | undefined,
  ): Promise<{ suggestGoalId?: string; suggestGoalIds?: string[] }> {
    if (!toAccountId) {
      return {};
    }
    const goalIds = await this.query.findIncompleteSavingsGoalIdsByAccount(
      userId,
      toAccountId,
    );
    if (goalIds.length === 1) {
      return { suggestGoalId: goalIds[0] };
    }
    if (goalIds.length > 1) {
      return { suggestGoalIds: goalIds };
    }
    return {};
  }

  private async resolveTargetLedgerCurrency(
    userId: string,
    accountId: string | undefined,
    cardId: string | undefined,
    fallbackCurrency: string,
  ): Promise<string> {
    if (accountId) {
      const account = await this.query.findAccountById(accountId, userId);
      if (!account) {
        throw new NotFoundException({
          code: ACCOUNT_NOT_FOUND,
          message: ACCOUNT_NOT_FOUND_MESSAGE,
        });
      }
      return account.currency;
    }
    if (cardId) {
      return fallbackCurrency;
    }
    throw new BadRequestException({
      code: TRANSFER_TARGET_NOT_ACCOUNT,
      message: TRANSFER_TARGET_NOT_ACCOUNT_MESSAGE,
    });
  }
}
