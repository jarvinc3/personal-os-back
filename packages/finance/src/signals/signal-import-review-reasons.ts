import { Injectable } from '@nestjs/common';
import type { RoutedSignal } from '@personal-os/contracts';
import {
  isAtmMovementClass,
  isCardPaymentMovementClass,
  isTransferMovementClass,
  type MovementClass,
} from '../ledger/domain/movement-class';
import {
  financeValidationReviewReasons,
  orderFinanceReviewReasons,
} from './finance-review-reasons';
import {
  parseSignalPayload,
  resolveImportStatus,
  resolveMovementClass,
  type SignalCandidate,
} from './signal-import-payload';
import type { ImportResolutionOverride } from './signal-import-plan';
import { CardPaymentTargets } from './signal-card-payment-targets';
import { inheritCurrencyFromAccountHint } from './signal-currency';
import { SignalFundTransferPlanner } from './signal-fund-transfer-planner.service';
import { SignalImportTargets } from './signal-import-targets';
import { SignalReversalPlanner } from './signal-reversal-planner';

/**
 * Reúne los motivos de revisión que la corrida todavía no usó para decidir.
 * Solo lee el payload y los destinos; no escribe ni cambia el plan.
 */
@Injectable()
export class SignalImportReviewReasons {
  constructor(
    private readonly targets: SignalImportTargets,
    private readonly cardPaymentTargets: CardPaymentTargets,
    private readonly reversalPlanner: SignalReversalPlanner,
    private readonly fundTransfers: SignalFundTransferPlanner,
  ) {}

  async collect({
    signal,
    primaryReason,
    override,
  }: {
    signal: RoutedSignal;
    primaryReason?: string;
    override?: ImportResolutionOverride;
  }): Promise<string[]> {
    const reasons = primaryReason ? [primaryReason] : ['REVIEW_REQUIRED'];
    const payload = parseSignalPayload(signal.payload);
    const baseCandidate = payload?.transaction ?? null;
    if (
      !payload ||
      !baseCandidate ||
      baseCandidate.kind === 'NOT_TRANSACTION'
    ) {
      return orderFinanceReviewReasons(reasons);
    }
    const accounts = await this.targets.findActiveAccounts(signal.userId);
    const candidate = inheritCurrencyFromAccountHint({
      candidate: baseCandidate,
      accounts,
    });
    reasons.push(...financeValidationReviewReasons(candidate));

    const movementClass = resolveMovementClass(candidate);
    const status = resolveImportStatus({ payload, candidate });
    if (status === 'REVERSED') {
      reasons.push(...(await this.reversalReasons({ signal, candidate })));
      return orderFinanceReviewReasons(reasons);
    }
    const fundPlan = await this.fundTransfers.plan({
      signal,
      payload,
      candidate,
      accounts,
      explicitCurrency: baseCandidate.currency,
    });
    if (!fundPlan) {
      reasons.push(...transferDirectionReasons({ candidate, movementClass }));
    } else if (
      fundPlan.kind === 'RECORD' &&
      fundPlan.status === 'REVIEW_REQUIRED' &&
      fundPlan.reason
    ) {
      reasons.push(fundPlan.reason);
      return orderFinanceReviewReasons(reasons);
    } else {
      return orderFinanceReviewReasons(reasons);
    }
    if (isCardPaymentMovementClass(movementClass)) {
      reasons.push(
        ...(await this.cardPaymentReasons({
          signal,
          candidate,
          status,
          accounts,
          confirmedByUser: override?.confirmedByUser ?? false,
        })),
      );
      return orderFinanceReviewReasons(reasons);
    }
    if (isTransferMovementClass(movementClass)) {
      reasons.push(
        ...this.transferReasons({ candidate, movementClass, accounts }),
      );
      return orderFinanceReviewReasons(reasons);
    }
    reasons.push(
      ...(await this.instrumentReasons({
        signal,
        candidate,
        movementClass,
        accounts,
      })),
    );
    return orderFinanceReviewReasons(reasons);
  }

  private async reversalReasons({
    signal,
    candidate,
  }: {
    signal: RoutedSignal;
    candidate: SignalCandidate;
  }): Promise<string[]> {
    const canResolveReversalWithoutDate = Boolean(
      candidate.reverseOfBankReference ||
      candidate.reverseOfEmailMessageId ||
      !candidate.merchant ||
      candidate.transactionDate,
    );
    if (
      candidate.amount == null ||
      !candidate.currency ||
      !canResolveReversalWithoutDate
    ) {
      return [];
    }
    const reversalPlan = await this.reversalPlanner.build({
      signal,
      candidate,
    });
    if (
      reversalPlan.kind === 'RECORD' &&
      reversalPlan.status === 'REVIEW_REQUIRED' &&
      reversalPlan.reason
    ) {
      return [reversalPlan.reason];
    }
    return [];
  }

  private async cardPaymentReasons({
    signal,
    candidate,
    status,
    accounts,
    confirmedByUser,
  }: {
    signal: RoutedSignal;
    candidate: SignalCandidate;
    status: string;
    accounts: Awaited<ReturnType<SignalImportTargets['findActiveAccounts']>>;
    confirmedByUser: boolean;
  }): Promise<string[]> {
    const reasons: string[] = [];
    if (status !== 'CONFIRMED' && !confirmedByUser) {
      reasons.push('CARD_PAYMENT_NOT_CONFIRMED');
    }
    const card = await this.cardPaymentTargets.resolveCard({
      userId: signal.userId,
      lastFour: candidate.last4 ?? null,
    });
    if (card.kind === 'review') {
      reasons.push(card.reason);
    }
    const account = this.cardPaymentTargets.resolveAccount({
      accounts,
      accountNumberLast4: candidate.accountNumberLast4 ?? null,
    });
    if (account.kind === 'review') {
      reasons.push(account.reason);
    }
    if (
      card.kind === 'resolved' &&
      candidate.currency &&
      !card.currencies.includes(candidate.currency)
    ) {
      reasons.push('CARD_CURRENCY_MISSING');
    }
    return reasons;
  }

  private transferReasons({
    candidate,
    movementClass,
    accounts,
  }: {
    candidate: SignalCandidate;
    movementClass: MovementClass;
    accounts: Awaited<ReturnType<SignalImportTargets['findActiveAccounts']>>;
  }): string[] {
    const transferTarget = this.targets.resolveTransferTarget({
      candidate,
      movementClass,
      accounts,
    });
    return transferTarget.kind === 'review' ? [transferTarget.reason] : [];
  }

  private async instrumentReasons({
    signal,
    candidate,
    movementClass,
    accounts,
  }: {
    signal: RoutedSignal;
    candidate: SignalCandidate;
    movementClass: MovementClass;
    accounts: Awaited<ReturnType<SignalImportTargets['findActiveAccounts']>>;
  }): Promise<string[]> {
    const reasons: string[] = [];
    const cards = await this.targets.findActiveCards(signal.userId);
    const ledgerTarget = this.targets.resolveInstrumentTarget({
      candidate,
      movementClass,
      accounts,
      cards,
    });
    if (ledgerTarget.kind !== 'unique') {
      reasons.push(
        ledgerTarget.kind === 'ambiguous'
          ? 'AMBIGUOUS_LEDGER_TARGET'
          : 'NO_LEDGER_TARGET',
      );
    }
    if (isAtmMovementClass(movementClass)) {
      const cashAccountId = await this.targets.resolveCashAccountId(
        signal.userId,
      );
      if (!cashAccountId) {
        reasons.push('ATM_CASH_ACCOUNT_AMBIGUOUS');
      }
    }
    return reasons;
  }
}

function transferDirectionReasons({
  candidate,
  movementClass,
}: {
  candidate: SignalCandidate;
  movementClass: MovementClass;
}): string[] {
  const reasons: string[] = [];
  if (
    candidate.direction === 'TRANSFER' &&
    !isTransferMovementClass(movementClass)
  ) {
    reasons.push('TRANSFER_DIRECTION_AMBIGUOUS');
  }
  if (isTransferMovementClass(movementClass) && !candidate.direction) {
    reasons.push('TRANSFER_SIDE_MISSING');
  }
  return reasons;
}
