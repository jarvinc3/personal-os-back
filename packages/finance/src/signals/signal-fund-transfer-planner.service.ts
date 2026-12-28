import { Injectable } from '@nestjs/common';
import type { RoutedSignal } from '@personal-os/contracts';
import { resolveTransferAccount } from '../ledger/application/resolve-transfer-import';
import {
  ImportFinancialTransactionUseCase,
  type ImportTransferInput,
} from '../ledger/application/import-financial-transaction.use-case';
import type { MovementClass } from '../ledger/domain/movement-class';
import {
  buildSignalImportMetadata,
  failedPlan,
  duplicatePlan,
  reviewPlan,
  TRANSACTION_NOT_APPLIED_REASON,
  type ImportPlan,
  type ImportReviewEvidence,
} from './signal-import-plan';
import {
  resolveImportStatus,
  type SignalCandidate,
  type SignalPayload,
} from './signal-import-payload';
import type { ActiveLedgerAccount } from './signal-import-targets';
import type { FundMatch } from './signal-fund-match';
import { SignalFundMatcher } from './signal-fund-matcher.service';

const REVERSED_BANK_STATUSES = new Set(['REVERSED', 'REFUNDED', 'CHARGEBACK']);

type FundPlanInput = {
  signal: RoutedSignal;
  payload: SignalPayload;
  candidate: SignalCandidate;
  accounts: readonly ActiveLedgerAccount[];
  explicitCurrency?: string;
};

type ResolvedTransferPlan = {
  transfer: ImportTransferInput;
  movementClass: MovementClass;
};

/** Reconoce aportes y retiros de fondos y los convierte en transferencia de dos patas. */
@Injectable()
export class SignalFundTransferPlanner {
  constructor(
    private readonly funds: SignalFundMatcher,
    private readonly importTransaction: ImportFinancialTransactionUseCase,
  ) {}

  async plan({
    signal,
    payload,
    candidate,
    accounts,
    explicitCurrency,
  }: FundPlanInput): Promise<ImportPlan | null> {
    if (candidate.amount == null || !candidate.transactionDate) {
      return null;
    }
    if (
      candidate.bankStatusNormalized &&
      REVERSED_BANK_STATUSES.has(candidate.bankStatusNormalized)
    ) {
      return null;
    }
    const resolved = await this.funds.detect({
      userId: signal.userId,
      payload,
      candidate,
    });
    if (!resolved) {
      return null;
    }
    const status = resolveImportStatus({ payload, candidate });
    if (status === 'REVERSED') {
      return null;
    }
    if (status === 'DECLINED' || status === 'CANCELLED') {
      return failedPlan(TRANSACTION_NOT_APPLIED_REASON);
    }
    if (status !== 'CONFIRMED') {
      return reviewPlan('TRANSFER_NOT_CONFIRMED', fundEvidence(resolved.match));
    }
    if (!resolved.direction) {
      return reviewPlan(
        'TRANSFER_DIRECTION_AMBIGUOUS',
        fundEvidence(resolved.match),
      );
    }
    const bankAccounts = accounts.filter(
      (account) => account.type !== 'CASH' && account.type !== 'INVESTMENT',
    );
    const bankResolution = resolveTransferAccount({
      accountNumberHint: candidate.accountNumberLast4 ?? null,
      hasCardLast4Hint: Boolean(candidate.last4),
      accounts: bankAccounts,
    });
    if (bankResolution.kind !== 'unique') {
      return reviewPlan(bankResolution.reason, {
        accountNumberHint: candidate.accountNumberLast4 ?? null,
        cardLast4Hint: candidate.last4 ?? null,
        ...(bankResolution.kind === 'ambiguous'
          ? { candidateAccountIds: bankResolution.candidateAccountIds }
          : {}),
      });
    }
    const fundPlan = resolveFundAccount(resolved.match);
    if (fundPlan.kind === 'review') {
      return fundPlan.plan;
    }
    const plan = this.buildTransferPlan({
      signal,
      payload,
      candidate,
      accounts,
      direction: resolved.direction,
      match: resolved.match,
      fundAccount: fundPlan.account,
      bankAccountId: bankResolution.accountId,
      explicitCurrency,
    });
    if (plan.kind === 'review') {
      return plan.plan;
    }
    const decision =
      typeof this.importTransaction.previewImportedTransfer === 'function'
        ? await this.importTransaction.previewImportedTransfer(signal.userId, {
            sourceAccountId: plan.resolved.transfer.sourceAccountId,
            destinationAccountId: plan.resolved.transfer.destinationAccountId,
            amount: plan.resolved.transfer.amount,
            currency: plan.resolved.transfer.currency,
            transactionDate: plan.resolved.transfer.transactionDate,
            externalReference: plan.resolved.transfer.externalReference,
          })
        : { kind: 'new' as const };
    if (decision.kind === 'duplicate') {
      return duplicatePlan(decision.transactionId);
    }
    if (decision.kind === 'review') {
      return reviewPlan(decision.reason, {
        externalReference: candidate.bankReference ?? null,
        candidateTransactionIds: decision.candidateTransactionIds,
      });
    }
    return {
      kind: 'TRANSFER',
      transfer: plan.resolved.transfer,
      movementClass: plan.resolved.movementClass,
    };
  }

  private buildTransferPlan({
    signal,
    payload,
    candidate,
    accounts,
    direction,
    match,
    fundAccount,
    bankAccountId,
    explicitCurrency,
  }: {
    signal: RoutedSignal;
    payload: SignalPayload;
    candidate: SignalCandidate;
    accounts: readonly ActiveLedgerAccount[];
    direction: 'CONTRIBUTION' | 'WITHDRAWAL';
    match: FundMatch;
    fundAccount: NonNullable<FundMatch['accounts'][number]>;
    bankAccountId: string;
    explicitCurrency?: string;
  }):
    | { kind: 'review'; plan: ImportPlan }
    | { kind: 'resolved'; resolved: ResolvedTransferPlan } {
    const bankAccount = accounts.find(
      (account) => account.id === bankAccountId,
    );
    if (!bankAccount) {
      return {
        kind: 'review',
        plan: reviewPlan('TRANSFER_ACCOUNT_NOT_FOUND'),
      };
    }
    const sourceAccount =
      direction === 'CONTRIBUTION' ? bankAccount : fundAccount;
    const destinationAccount =
      direction === 'CONTRIBUTION' ? fundAccount : bankAccount;
    const currency = explicitCurrency ?? sourceAccount.currency;
    const movementClass: MovementClass =
      direction === 'CONTRIBUTION' ? 'TRANSFER_OUT' : 'TRANSFER_IN';
    const amount = candidate.amount!;
    const transactionDate = new Date(candidate.transactionDate!);
    const description =
      candidate.serviceName ??
      candidate.serviceProvider ??
      candidate.merchant ??
      (direction === 'CONTRIBUTION' ? 'Aporte a fondo' : 'Retiro de fondo');
    const metadata = {
      ...buildSignalImportMetadata({
        signal,
        payload,
        candidate,
        movementClass,
        amount,
        currency,
      }),
      fundTransfer: {
        direction,
        institution: match.institution?.name ?? null,
        catalogId: match.institution?.catalogId ?? null,
        provider: candidate.serviceProvider ?? null,
        service: candidate.serviceName ?? null,
      },
    };
    return {
      kind: 'resolved',
      resolved: {
        movementClass,
        transfer: {
          sourceAccountId: sourceAccount.id,
          sourceAccountCurrency: sourceAccount.currency,
          destinationAccountId: destinationAccount.id,
          destinationAccountCurrency: destinationAccount.currency,
          amount,
          currency,
          transactionDate,
          externalReference: candidate.bankReference ?? null,
          importReference: signal.signalId,
          aiMetadata: metadata,
          description,
          notes: null,
          status: 'CONFIRMED',
        },
      },
    };
  }
}

function resolveFundAccount(
  match: FundMatch,
):
  | { kind: 'resolved'; account: FundMatch['accounts'][number] }
  | { kind: 'review'; plan: ImportPlan } {
  if (match.multipleInstitutions) {
    return {
      kind: 'review',
      plan: reviewPlan('TRANSFER_FUND_ACCOUNT_AMBIGUOUS', fundEvidence(match)),
    };
  }
  if (match.accounts.length === 0) {
    return {
      kind: 'review',
      plan: reviewPlan('TRANSFER_FUND_ACCOUNT_NOT_FOUND', fundEvidence(match)),
    };
  }
  if (match.accounts.length > 1) {
    return {
      kind: 'review',
      plan: reviewPlan('TRANSFER_FUND_ACCOUNT_AMBIGUOUS', {
        ...fundEvidence(match),
        candidateAccountIds: match.accounts.map((account) => account.id),
      }),
    };
  }
  return { kind: 'resolved', account: match.accounts[0] };
}

function fundEvidence(match: FundMatch): ImportReviewEvidence {
  return {
    fundInstitution: match.institution?.name ?? null,
    fundInstitutionType: match.institution?.type ?? null,
    fundDomain: match.institution?.domain ?? null,
    fundCatalogId: match.institution?.catalogId ?? null,
  };
}
