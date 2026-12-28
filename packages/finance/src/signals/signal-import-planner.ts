import { Injectable } from '@nestjs/common';
import type { RoutedSignal } from '@personal-os/contracts';
import {
  isTransferMovementClass,
  type MovementClass,
} from '../ledger/domain/movement-class';
import type {
  FinTransactionStatusValue,
  ManualTransactionType,
} from '../shared/domain/transaction-status';
import type {
  ImportPlan,
  ImportResolutionOverride,
} from './signal-import-plan';
import {
  failedPlan,
  returnPlan,
  reviewPlan,
  TRANSACTION_NOT_APPLIED_REASON,
} from './signal-import-plan';
import { SignalImportPlanGuard } from './signal-import-plan-guard';
import {
  FINANCE_TRANSACTION_SIGNAL,
  firstValidationReviewReason,
  isRejectedBankStatus,
  parseSignalPayload,
  resolveImportStatus,
  resolveMovementClass,
  resolveTransactionType,
  withResolvedTransactionDate,
  type SignalCandidate,
  type SignalPayload,
} from './signal-import-payload';
import { inheritCurrencyFromAccountHint } from './signal-currency';
import { SignalFundTransferPlanner } from './signal-fund-transfer-planner.service';
import { SignalImportTargets } from './signal-import-targets';
import { SignalPlanDispatch } from './signal-plan-dispatch';

const REVIEW_CONFIDENCE_THRESHOLD = 0.7;

type ImportRequest = {
  signal: RoutedSignal;
  override?: ImportResolutionOverride;
};

/** Lo que el plan de movimiento necesita, ya validado y clasificado. */
export type PreparedMovement = {
  kind: 'movement';
  payload: SignalPayload;
  candidate: SignalCandidate;
  movementClass: MovementClass;
  type: ManualTransactionType;
  status: FinTransactionStatusValue;
  amount: number;
  currency: string;
  transactionDate: Date;
};

/** Decide qué pasará con la señal antes de escribir nada en el ledger. */
@Injectable()
export class SignalImportPlanner {
  constructor(
    private readonly guard: SignalImportPlanGuard,
    private readonly targets: SignalImportTargets,
    private readonly dispatch: SignalPlanDispatch,
    private readonly fundTransfers: SignalFundTransferPlanner,
  ) {}

  async build({ signal, override }: ImportRequest): Promise<ImportPlan> {
    if (signal.signalType !== FINANCE_TRANSACTION_SIGNAL) {
      return returnPlan({
        outcome: 'REJECTED',
        domainReferences: [],
        reason: 'UNSUPPORTED_FINANCE_SIGNAL',
      });
    }

    const blockedPlan = await this.guard.blockedPlan({ signal, override });
    if (blockedPlan) {
      return blockedPlan;
    }

    const payload = parseSignalPayload(signal.payload);
    if (!payload) {
      return failedPlan('INVALID_SIGNAL_PAYLOAD');
    }
    const baseCandidate = withResolvedTransactionDate({
      candidate: payload.transaction,
      transactionDate: override?.transactionDate,
    });
    if (!baseCandidate || baseCandidate.kind === 'NOT_TRANSACTION') {
      return failedPlan('NO_TRANSACTION_CANDIDATE');
    }
    if (isRejectedBankStatus(baseCandidate.bankStatusNormalized)) {
      return failedPlan(TRANSACTION_NOT_APPLIED_REASON);
    }
    if (isLowConfidence(payload)) {
      return reviewPlan('LOW_CONFIDENCE_OR_NOT_FINANCE');
    }
    const accounts = await this.targets.findActiveAccounts(signal.userId);
    const candidate = inheritCurrencyFromAccountHint({
      candidate: baseCandidate,
      accounts,
    });
    const fundPlan = await this.fundTransfers.plan({
      signal,
      payload,
      candidate,
      accounts,
      explicitCurrency: baseCandidate.currency,
    });
    if (fundPlan) {
      return fundPlan;
    }
    const validationPlan = this.validationPlan(candidate);
    if (validationPlan) {
      return validationPlan;
    }
    const movementClass = resolveMovementClass(candidate);
    const directionPlan = transferDirectionPlan(candidate, movementClass);
    if (directionPlan) {
      return directionPlan;
    }
    const cards = await this.targets.findActiveCards(signal.userId);
    const prepared: PreparedMovement = {
      kind: 'movement',
      payload,
      candidate,
      movementClass,
      type: resolveTransactionType(candidate, movementClass),
      status: resolveImportStatus({ payload, candidate }),
      amount: candidate.amount!,
      currency: candidate.currency!,
      transactionDate: new Date(candidate.transactionDate!),
    };
    return this.dispatch.decide({
      prepared,
      signal,
      accounts,
      cards,
      override,
    });
  }

  private validationPlan(candidate: SignalCandidate): ImportPlan | null {
    const reason = firstValidationReviewReason(candidate);
    if (!reason) {
      return null;
    }
    if (reason !== 'TRANSACTION_DATE_SUGGESTED') {
      return reviewPlan(reason);
    }
    return reviewPlan(reason, {
      suggestedTransactionDate: candidate.suggestedTransactionDate ?? null,
      suggestedTransactionDateSource:
        candidate.suggestedTransactionDateSource ?? null,
    });
  }
}

function isLowConfidence(payload: SignalPayload): boolean {
  if (payload.relevance === false) {
    return true;
  }
  if (!payload.routes?.includes('FINANCE')) {
    return true;
  }
  return (payload.confidence ?? 0) < REVIEW_CONFIDENCE_THRESHOLD;
}

function transferDirectionPlan(
  candidate: SignalCandidate,
  movementClass: MovementClass,
): ImportPlan | null {
  if (
    candidate.direction === 'TRANSFER' &&
    !isTransferMovementClass(movementClass)
  ) {
    return reviewPlan('TRANSFER_DIRECTION_AMBIGUOUS');
  }
  if (isTransferMovementClass(movementClass) && !candidate.direction) {
    return reviewPlan('TRANSFER_SIDE_MISSING');
  }
  return null;
}
