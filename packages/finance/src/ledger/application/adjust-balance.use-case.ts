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
import {
  ADJUSTMENT_RETURN_NOT_ALLOWED,
  ADJUSTMENT_RETURN_NOT_ALLOWED_MESSAGE,
  ADJUSTMENT_RETURN_SIGN_MISMATCH,
  ADJUSTMENT_RETURN_SIGN_MISMATCH_MESSAGE,
  INVESTMENT_ADJUSTMENT_LABELS,
  isInvestmentAccountType,
  type InvestmentAdjustmentKind,
} from '../../shared/domain/investment-adjustment';
import { roundMoney } from '../../shared/domain/money';
import { mapLedgerTransaction } from './ledger-mappers';
import type { LedgerWriteRepositoryPort } from './ports/ledger-write.repository.port';
import type { LedgerQueryRepositoryPort } from './ports/ledger-query.repository.port';

export type AdjustBalanceCommand = {
  accountId?: string;
  cardId?: string;
  currency?: string;
  balance: number;
  description?: string;
  transactionDate?: Date;
  kind?: InvestmentAdjustmentKind;
};

@Injectable()
export class AdjustBalanceUseCase {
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

  async execute(userId: string, command: AdjustBalanceCommand) {
    const hasAccount = Boolean(command.accountId);
    const hasCard = Boolean(command.cardId);
    if (hasAccount === hasCard) {
      throw new BadRequestException(
        'Indica exactamente uno de accountId o cardId',
      );
    }
    if (hasCard && !command.currency) {
      throw new BadRequestException(
        'Los ajustes de tarjeta requieren una moneda',
      );
    }

    const target = await this.query.findBalanceAdjustmentTarget(userId, {
      accountId: command.accountId,
      cardId: command.cardId,
      currency: command.currency,
    });
    if (!target) {
      throw new NotFoundException('Cuenta o tarjeta no encontrada');
    }

    const adjustmentKind = resolveAdjustmentKind(
      target.accountType,
      command.kind,
    );
    const delta = roundMoney(command.balance - target.currentBalance);
    if (delta === 0) {
      return {
        adjusted: false,
        balance: target.currentBalance,
        transaction: null,
      };
    }
    assertAdjustmentKindMatchesDelta(adjustmentKind, delta);

    const description = adjustmentKind
      ? INVESTMENT_ADJUSTMENT_LABELS[adjustmentKind]
      : command.description;
    const transactionDate = command.transactionDate ?? new Date();
    const userBaseCurrency = await this.baseCurrency.execute(userId);
    const amounts = await this.resolveAmounts.execute({
      amount: Math.abs(delta),
      currency: target.currency,
      ledgerCurrency: target.currency,
      baseCurrency: userBaseCurrency,
      transactionDate,
    });

    const created = await this.repo.createBalanceAdjustment(userId, {
      accountId: target.accountId,
      cardId: target.cardId,
      amounts: {
        ...amounts,
        ledgerAmount: delta,
      },
      ...(description ? { description } : {}),
      ...(adjustmentKind ? { adjustmentKind } : {}),
      transactionDate,
    });
    if (!created) {
      throw new NotFoundException('Cuenta o tarjeta no encontrada');
    }

    void this.relay.wake();
    return {
      adjusted: true,
      balance: command.balance,
      transaction: mapLedgerTransaction(created.transaction),
    };
  }
}

function resolveAdjustmentKind(
  accountType: string | null,
  kind: InvestmentAdjustmentKind | undefined,
): InvestmentAdjustmentKind | undefined {
  if (!kind) {
    return undefined;
  }
  if (!isInvestmentAccountType(accountType)) {
    throw new BadRequestException({
      code: ADJUSTMENT_RETURN_NOT_ALLOWED,
      message: ADJUSTMENT_RETURN_NOT_ALLOWED_MESSAGE,
    });
  }
  return kind;
}

function assertAdjustmentKindMatchesDelta(
  kind: InvestmentAdjustmentKind | undefined,
  delta: number,
): void {
  if (!kind) {
    return;
  }
  const valid = kind === 'RETURN' ? delta > 0 : delta < 0;
  if (!valid) {
    throw new BadRequestException({
      code: ADJUSTMENT_RETURN_SIGN_MISMATCH,
      message: ADJUSTMENT_RETURN_SIGN_MISMATCH_MESSAGE,
    });
  }
}
