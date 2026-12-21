import { Inject, Injectable } from '@nestjs/common';
import type { CursorQueryDto } from '@personal-os/core';
import { AnalyticsService } from './analytics/application/analytics.service';
import { WeeklySummaryService } from './analytics/application/weekly-summary.service';
import { BalanceSheetService } from './balance-sheet/application/balance-sheet.service';
import { CatalogService } from './catalog/application/catalog.service';
import type { CreateCategoryDto } from './catalog/presentation/dto/create-category.dto';
import type { CreateAccountDto } from './catalog/presentation/dto/create-account.dto';
import type { UpdateAccountDto } from './catalog/presentation/dto/update-account.dto';
import type { CreateCardDto } from './catalog/presentation/dto/create-card.dto';
import type { UpdateCardDto } from './catalog/presentation/dto/update-card.dto';
import type { UpdateCardBalanceDto } from './catalog/presentation/dto/update-card-balance.dto';
import type { UpdateCategoryDto } from './catalog/presentation/dto/update-category.dto';
import type { CreateInstitutionDto } from './catalog/presentation/dto/create-institution.dto';
import type { UpdateInstitutionDto } from './catalog/presentation/dto/update-institution.dto';
import { BalanceIntegrityService } from './integrity/application/balance-integrity.service';
import type { IntegrityTarget } from './integrity/infrastructure/integrity.repository';
import type { CreateLoanDto } from './planning/presentation/dto/create-loan.dto';
import type { CreateReceivableDto } from './planning/presentation/dto/create-receivable.dto';
import type { UpdateReceivableDto } from './planning/presentation/dto/update-receivable.dto';
import type { CreateRecurringDto } from './recurring/presentation/dto/create-recurring.dto';
import type { UpdateRecurringDto } from './recurring/presentation/dto/update-recurring.dto';
import type { UpdateTransferDto } from './ledger/presentation/dto/create-transfer.dto';
import type { UpdateCardPaymentDto } from './ledger/presentation/dto/create-card-payment.dto';
import { UpdateTransferUseCase } from './ledger/application/update-transfer.use-case';
import { UpdateCardPaymentUseCase } from './ledger/application/update-card-payment.use-case';
import type { MerchantKind } from './merchants/domain/merchant-kind';
import type { CreateMerchantDto } from './merchants/presentation/dto/create-merchant.dto';
import type { ListMerchantsQueryDto } from './merchants/presentation/dto/list-merchants-query.dto';
import type { UpdateMerchantDto } from './merchants/presentation/dto/update-merchant.dto';
import { ChangeBaseCurrencyUseCase } from './fx/application/change-base-currency.use-case';
import { GetExchangeRatesUseCase } from './fx/application/get-exchange-rates.use-case';
import { ResolveUserBaseCurrencyUseCase } from './fx/application/resolve-user-base-currency';
import type { AdjustBalanceCommand } from './ledger/application/adjust-balance.use-case';
import { AdjustBalanceUseCase } from './ledger/application/adjust-balance.use-case';
import type {
  CreateCardPaymentCommand,
  CreateTransactionCommand,
  CreateTransferCommand,
  ListTransactionsQuery,
  UpdateTransactionCommand,
} from './ledger/application/commands/ledger.commands';
import { ConfirmTransactionUseCase } from './ledger/application/confirm-transaction.use-case';
import { ConfirmTransferUseCase } from './ledger/application/confirm-transfer.use-case';
import { CreateCardPaymentUseCase } from './ledger/application/create-card-payment.use-case';
import { CreateTransactionUseCase } from './ledger/application/create-transaction.use-case';
import { CreateTransferUseCase } from './ledger/application/create-transfer.use-case';
import { DeleteTransactionUseCase } from './ledger/application/delete-transaction.use-case';
import { LedgerQueryService } from './ledger/application/ledger-query.service';
import { MarkNotDuplicateUseCase } from './ledger/application/mark-not-duplicate.use-case';
import { ReverseTransactionUseCase } from './ledger/application/reverse-transaction.use-case';
import { ReverseTransferUseCase } from './ledger/application/reverse-transfer.use-case';
import { UnconfirmTransactionUseCase } from './ledger/application/unconfirm-transaction.use-case';
import { UnconfirmTransferUseCase } from './ledger/application/unconfirm-transfer.use-case';
import { UpdateTransactionUseCase } from './ledger/application/update-transaction.use-case';
import { MerchantsService } from './merchants/application/merchants.service';
import type { MerchantMergeImpact } from './merchants/application/merchants.service';
import { WriteOffReceivableUseCase } from './planning/application/write-off-receivable.use-case';
import { MergeTransactionUseCase } from './ledger/application/merge-transaction.use-case';
import { DeletionImpactService } from './shared/application/deletion-impact.service';
import { DeletionLifecycleService } from './shared/application/deletion-lifecycle.service';
import { RecycleBinService } from './shared/application/recycle-bin.service';
import type { DeletionEntity } from './shared/domain/deletion-snapshot';
import type { DeletionImpact } from './shared/domain/deletion-impact';
import type { DeletionImpactKind } from './shared/domain/deletion-impact';
import type { PendingDeletion } from './shared/domain/recycle-bin';
import { AllocateToGoalUseCase } from './planning/application/allocate-to-goal.use-case';
import type { LoanPrepaymentCommand } from './planning/application/apply-loan-prepayment.use-case';
import { ApplyLoanPrepaymentUseCase } from './planning/application/apply-loan-prepayment.use-case';
import { ApplyReceivableCreditUseCase } from './planning/application/apply-receivable-credit.use-case';
import {
  LinkTransactionUseCase,
  type LinkTransactionCommand,
} from './planning/application/link-transaction.use-case';
import type { PayInstallmentCommand } from './planning/application/pay-next-loan-installment.use-case';
import { PayNextLoanInstallmentUseCase } from './planning/application/pay-next-loan-installment.use-case';
import { PlanningService } from './planning/application/planning.service';
import { RecordReceivablePaymentUseCase } from './planning/application/record-receivable-payment.use-case';
import { RemoveSavingsGoalContributionUseCase } from './planning/application/remove-savings-goal-contribution.use-case';
import { UnlinkTransactionUseCase } from './planning/application/unlink-transaction.use-case';
import type { ApplyReceivableCreditDto } from './planning/presentation/dto/apply-receivable-credit.dto';
import type { CreateBudgetDto } from './planning/presentation/dto/create-budget.dto';
import type { CreateReceivablePaymentDto } from './planning/presentation/dto/create-receivable-payment.dto';
import type { CreateSavingsGoalAllocationDto } from './planning/presentation/dto/create-savings-goal-allocation.dto';
import type { CreateSavingsGoalDto } from './planning/presentation/dto/create-savings-goal.dto';
import type { UpdateBudgetDto } from './planning/presentation/dto/update-budget.dto';
import type { UpdateLoanDto } from './planning/presentation/dto/update-loan.dto';
import type { UpdateSavingsGoalDto } from './planning/presentation/dto/update-savings-goal.dto';
import { ReconciliationsService } from './reconciliation/application/reconciliations.service';
import type { BankChargesGroupBy } from './reconciliation/presentation/dto/bank-charges-query.dto';
import type { CreateReconciliationDto } from './reconciliation/presentation/dto/create-reconciliation.dto';
import type { ListReconciliationsQueryDto } from './reconciliation/presentation/dto/list-reconciliations-query.dto';
import type { PreviewReconciliationDto } from './reconciliation/presentation/dto/preview-reconciliation.dto';
import { RecurringService } from './recurring/application/recurring.service';
import type {
  ListRecurringQueryDto,
  UpcomingRecurringQueryDto,
} from './recurring/presentation/dto/list-recurring-query.dto';
import { WipeFinanceUserDataUseCase } from './shared/application/wipe-finance-user-data.use-case';
import { ImportReviewResolutionService } from './signals/import-review-resolution.service';
import type { ResolveImportReviewInput } from './signals/import-review-resolution.service';
import { CardStatementsService } from './statements/application/card-statements.service';
import { StatementImportsService } from './statements/application/statement-imports.service';
import { InstrumentHistoryService } from './catalog/application/instrument-history.service';
import { QuickEntryService } from './quick-entry/application/quick-entry.service';
import { EXCHANGE_RATE_PORT } from './shared/application/tokens';
import type { ExchangeRatePort } from './fx/application/ports/exchange-rate.port';
import type { UpdateCardStatementDto } from './statements/presentation/dto/update-card-statement.dto';
import { SubscriptionsService } from './subscriptions/application/subscriptions.service';
import type { SubscriptionBreakdown } from './subscriptions/presentation/dto/subscription-breakdown-query.dto';
import type { UpdateSubscriptionDto } from './subscriptions/presentation/dto/update-subscription.dto';
import type { UpcomingSubscriptionsQueryDto } from './subscriptions/presentation/dto/upcoming-subscriptions-query.dto';
import { LogoService } from '@personal-os/logos';
/**
 * Stable public API for AI tools and external modules.
 * Root composition only — no god service underneath.
 */
@Injectable()
export class FinanceFacade {
  constructor(
    private readonly ledgerQueries: LedgerQueryService,
    private readonly createTx: CreateTransactionUseCase,
    private readonly updateTx: UpdateTransactionUseCase,
    private readonly confirmTx: ConfirmTransactionUseCase,
    private readonly adjustBalanceTx: AdjustBalanceUseCase,
    private readonly unconfirmTx: UnconfirmTransactionUseCase,
    private readonly confirmTransferTx: ConfirmTransferUseCase,
    private readonly unconfirmTransferTx: UnconfirmTransferUseCase,
    private readonly deleteTx: DeleteTransactionUseCase,
    private readonly markNotDuplicateTx: MarkNotDuplicateUseCase,
    private readonly reverseTx: ReverseTransactionUseCase,
    private readonly reverseTransferTx: ReverseTransferUseCase,
    private readonly createTransfer: CreateTransferUseCase,
    private readonly createCardPaymentTx: CreateCardPaymentUseCase,
    private readonly catalog: CatalogService,
    private readonly history: InstrumentHistoryService,
    private readonly quickEntry: QuickEntryService,
    @Inject(EXCHANGE_RATE_PORT)
    private readonly exchangeRatesPort: ExchangeRatePort,
    private readonly planning: PlanningService,
    private readonly payLoanInstallment: PayNextLoanInstallmentUseCase,
    private readonly prepayLoanTx: ApplyLoanPrepaymentUseCase,
    private readonly allocateToGoal: AllocateToGoalUseCase,
    private readonly removeGoalContribution: RemoveSavingsGoalContributionUseCase,
    private readonly recordReceivable: RecordReceivablePaymentUseCase,
    private readonly applyReceivableCreditTx: ApplyReceivableCreditUseCase,
    private readonly analytics: AnalyticsService,
    private readonly weeklySummaryReport: WeeklySummaryService,
    private readonly balanceSheetReport: BalanceSheetService,
    private readonly statements: CardStatementsService,
    private readonly statementImports: StatementImportsService,
    private readonly importReviews: ImportReviewResolutionService,
    private readonly integrity: BalanceIntegrityService,
    private readonly logos: LogoService,
    private readonly linkTx: LinkTransactionUseCase,
    private readonly unlinkTx: UnlinkTransactionUseCase,
    private readonly wipeFinance: WipeFinanceUserDataUseCase,
    private readonly resolveBaseCurrency: ResolveUserBaseCurrencyUseCase,
    private readonly changeBaseCurrencyTx: ChangeBaseCurrencyUseCase,
    private readonly exchangeRates: GetExchangeRatesUseCase,
    private readonly merchants: MerchantsService,
    private readonly recurring: RecurringService,
    private readonly subscriptions: SubscriptionsService,
    private readonly reconciliations: ReconciliationsService,
    private readonly recycleBin: RecycleBinService,
    private readonly deletionImpact: DeletionImpactService,
    private readonly deletionLifecycle: DeletionLifecycleService,
    private readonly mergeTransactionTx: MergeTransactionUseCase,
    private readonly writeOffReceivableTx: WriteOffReceivableUseCase,
    private readonly updateTransferTx: UpdateTransferUseCase,
    private readonly updateCardPaymentTx: UpdateCardPaymentUseCase,
  ) {}
  getBaseCurrency(userId: string) {
    return this.resolveBaseCurrency.execute(userId);
  }
  changeBaseCurrency(userId: string, baseCurrency: string) {
    return this.changeBaseCurrencyTx.execute(userId, baseCurrency);
  }
  getExchangeRates(
    baseCurrency: string,
    quotes: readonly string[],
    asOf: Date,
  ) {
    return this.exchangeRates.execute(baseCurrency, quotes, asOf);
  }
  listAccounts(userId: string) {
    return this.catalog.listAccounts(userId);
  }
  getAccount(userId: string, id: string) {
    return this.catalog.getAccount(userId, id);
  }
  createAccount(userId: string, dto: CreateAccountDto) {
    return this.catalog.createAccount(userId, dto);
  }
  updateAccount(userId: string, id: string, dto: UpdateAccountDto) {
    return this.catalog.updateAccount(userId, id, dto);
  }
  getAccountHistory(userId: string, accountId: string, query: CursorQueryDto) {
    return this.history.getAccountHistory(userId, accountId, query);
  }
  listCards(userId: string) {
    return this.catalog.listCards(userId);
  }
  getCard(userId: string, id: string) {
    return this.catalog.getCard(userId, id);
  }
  createCard(userId: string, dto: CreateCardDto) {
    return this.catalog.createCard(userId, dto);
  }
  updateCard(userId: string, id: string, dto: UpdateCardDto) {
    return this.catalog.updateCard(userId, id, dto);
  }
  updateCardBalance(userId: string, id: string, dto: UpdateCardBalanceDto) {
    return this.catalog.updateCardBalance(userId, id, dto);
  }
  updateCardCreditLimit(
    userId: string,
    id: string,
    dto: { currency: string; creditLimit: number },
  ) {
    return this.catalog.updateCardCreditLimit(userId, id, dto);
  }
  getInstitution(userId: string, id: string) {
    return this.catalog.getInstitution(userId, id);
  }
  createInstitution(userId: string, dto: CreateInstitutionDto) {
    return this.catalog.createInstitution(userId, dto);
  }
  updateInstitution(userId: string, id: string, dto: UpdateInstitutionDto) {
    return this.catalog.updateInstitution(userId, id, dto);
  }
  getCardHistory(userId: string, cardId: string, query: CursorQueryDto) {
    return this.history.getCardHistory(userId, cardId, query);
  }
  listCurrencies() {
    return this.exchangeRatesPort.listCurrencies();
  }
  parseQuickEntry(userId: string, text: string) {
    return this.quickEntry.parse(userId, text);
  }
  listInstitutions(userId: string, limit: number) {
    return this.catalog.listInstitutionsPage(userId, { limit });
  }
  getAnalyticsSummary(userId: string, dateFrom?: string, dateTo?: string) {
    return this.analytics.getAnalyticsSummary(userId, dateFrom, dateTo);
  }
  getSpendingOverTime(
    userId: string,
    dateFrom?: string,
    dateTo?: string,
    groupBy?: 'day' | 'week' | 'month',
  ) {
    return this.analytics.getSpendingOverTime({
      userId,
      dateFrom,
      dateTo,
      granularity: groupBy,
    });
  }
  getWeeklySummary(userId: string, weekStart?: string) {
    return this.weeklySummaryReport.build(userId, weekStart);
  }
  getBalanceSheet(userId: string) {
    return this.balanceSheetReport.getBalanceSheet(userId);
  }
  listTransactions(userId: string, query: ListTransactionsQuery) {
    return this.ledgerQueries.listTransactions(userId, query);
  }
  getTransaction(userId: string, id: string) {
    return this.ledgerQueries.getTransaction(userId, id);
  }
  listPossibleDuplicates(userId: string) {
    return this.ledgerQueries.listTransactions(userId, {
      possibleDuplicates: true,
      limit: 50,
    });
  }
  createTransaction(
    userId: string,
    command: CreateTransactionCommand,
    source: 'MANUAL' | 'AI' = 'MANUAL',
  ) {
    return this.createTx.execute(userId, command, source);
  }
  updateTransaction(
    userId: string,
    id: string,
    command: UpdateTransactionCommand,
  ) {
    return this.updateTx.execute(userId, id, command);
  }
  confirmTransaction(userId: string, id: string) {
    return this.confirmTx.execute(userId, id);
  }
  markTransactionNotDuplicate(userId: string, id: string) {
    return this.markNotDuplicateTx.execute(userId, id);
  }
  confirmTransfer(userId: string, legId: string) {
    return this.confirmTransferTx.execute(userId, legId);
  }
  unconfirmTransfer(userId: string, legId: string) {
    return this.unconfirmTransferTx.execute(userId, legId);
  }
  deleteTransaction(
    userId: string,
    id: string,
    options: { permanent?: boolean } = {},
  ) {
    return this.deleteTx.execute(userId, id, options);
  }
  adjustBalance(userId: string, command: AdjustBalanceCommand) {
    return this.adjustBalanceTx.execute(userId, command);
  }
  linkTransaction(
    userId: string,
    transactionId: string,
    command: LinkTransactionCommand,
  ) {
    return this.linkTx.execute({
      userId,
      transactionId,
      command,
      now: new Date(),
    });
  }
  unlinkTransaction(userId: string, transactionId: string) {
    return this.unlinkTx.execute(userId, transactionId, new Date());
  }
  unconfirmTransaction(userId: string, id: string) {
    return this.unconfirmTx.execute(userId, id);
  }
  reverseTransaction(userId: string, id: string, aiMetadata?: unknown) {
    return this.reverseTx.execute(userId, id, aiMetadata);
  }
  /** Reversa las dos patas de una transferencia o de un pago de tarjeta. */
  reverseTransfer(userId: string, legId: string) {
    return this.reverseTransferTx.execute(userId, legId);
  }
  createTransferTransaction(userId: string, command: CreateTransferCommand) {
    return this.createTransfer.execute(userId, command);
  }
  createCardPayment(userId: string, command: CreateCardPaymentCommand) {
    return this.createCardPaymentTx.execute(userId, command);
  }
  async getCardStatements(userId: string, cardId: string) {
    const page = await this.statements.listCardStatements({
      userId,
      cardId,
      query: { limit: 20 },
      now: new Date(),
    });
    return page.items;
  }
  listCardStatementPage(userId: string, cardId: string, limit: number) {
    return this.statements.listCardStatements({
      userId,
      cardId,
      query: { limit },
      now: new Date(),
    });
  }
  getCardStatement(userId: string, cardId: string, statementId: string) {
    return this.statements.getStatementDetail({
      userId,
      cardId,
      statementId,
      now: new Date(),
    });
  }
  getBudgetStatus(userId: string) {
    return this.analytics.getBudgetStatus(userId);
  }
  getBudget(userId: string, id: string) {
    return this.planning.getBudget(userId, id);
  }
  getBudgetTransactions(userId: string, id: string, query: CursorQueryDto) {
    return this.planning.getBudgetTransactions(userId, id, query);
  }
  lookupBudgetLimits(userId: string, ids: readonly string[]) {
    return this.planning.lookupBudgetLimits(userId, ids);
  }
  payNextLoanInstallment(
    userId: string,
    loanId: string,
    command: PayInstallmentCommand = {},
  ) {
    return this.payLoanInstallment.execute({
      userId,
      loanId,
      now: new Date(),
      command,
    });
  }
  prepayLoan(userId: string, loanId: string, command: LoanPrepaymentCommand) {
    return this.prepayLoanTx.execute({
      userId,
      loanId,
      now: new Date(),
      command,
    });
  }
  getLoanSchedule(userId: string, loanId: string) {
    return this.planning.listLoanInstallments(userId, loanId);
  }
  listLoanInstallmentsPage(
    userId: string,
    loanId: string,
    query: CursorQueryDto,
  ) {
    return this.planning.listLoanInstallmentsPage(userId, loanId, query);
  }
  getLoan(userId: string, id: string) {
    return this.planning.getLoan(userId, id);
  }
  previewLoanPrepayment(
    userId: string,
    loanId: string,
    amount: number,
    mode: LoanPrepaymentCommand['mode'],
  ) {
    return this.prepayLoanTx.preview({ userId, loanId, amount, mode });
  }
  listBudgets(userId: string) {
    return this.planning.listBudgets(userId);
  }
  createBudget(userId: string, dto: CreateBudgetDto) {
    return this.planning.createBudget(userId, dto);
  }
  updateBudget(userId: string, id: string, dto: UpdateBudgetDto) {
    return this.planning.updateBudget(userId, id, dto);
  }
  deleteBudget(userId: string, id: string) {
    return this.planning.deleteBudget(userId, id);
  }
  listSavingsGoals(userId: string) {
    return this.planning.listSavingsGoals(userId);
  }
  createSavingsGoal(userId: string, dto: CreateSavingsGoalDto) {
    return this.planning.createSavingsGoal(userId, dto, new Date());
  }
  updateSavingsGoal(userId: string, id: string, dto: UpdateSavingsGoalDto) {
    return this.planning.updateSavingsGoal(userId, id, dto, new Date());
  }
  deleteSavingsGoal(userId: string, id: string) {
    return this.planning.deleteSavingsGoal(userId, id);
  }
  getSavingsGoal(userId: string, id: string) {
    return this.planning.getSavingsGoal(userId, id);
  }
  listSavingsGoalContributions(
    userId: string,
    goalId: string,
    query: CursorQueryDto,
  ) {
    return this.planning.listSavingsGoalContributions(userId, goalId, query);
  }
  getSavingsGoalContribution(
    userId: string,
    goalId: string,
    contributionId: string,
  ) {
    return this.planning.getSavingsGoalContribution(
      userId,
      goalId,
      contributionId,
    );
  }
  removeSavingsGoalContribution(
    userId: string,
    goalId: string,
    contributionId: string,
  ) {
    return this.removeGoalContribution.execute({
      userId,
      goalId,
      contributionId,
      now: new Date(),
    });
  }
  recordSavingsGoalContribution(
    userId: string,
    goalId: string,
    dto: CreateSavingsGoalAllocationDto,
  ) {
    return this.allocateToGoal.execute({
      userId,
      goalId,
      dto,
      now: new Date(),
    });
  }
  recordReceivablePayment(
    userId: string,
    receivableId: string,
    dto: CreateReceivablePaymentDto,
  ) {
    return this.recordReceivable.execute({
      userId,
      receivableId,
      dto,
      now: new Date(),
    });
  }
  applyReceivableCredit(
    userId: string,
    receivableId: string,
    dto: ApplyReceivableCreditDto,
  ) {
    return this.applyReceivableCreditTx.execute({
      userId,
      sourceReceivableId: receivableId,
      dto,
      now: new Date(),
    });
  }
  listLoans(userId: string) {
    return this.planning.listLoans(userId);
  }
  createLoan(userId: string, dto: CreateLoanDto) {
    return this.planning.createLoan(userId, dto, new Date());
  }
  listReceivables(userId: string) {
    return this.planning.listReceivables(userId);
  }
  getReceivable(userId: string, id: string) {
    return this.planning.getReceivable(userId, id);
  }
  createReceivable(userId: string, dto: CreateReceivableDto) {
    return this.planning.createReceivable(userId, dto);
  }
  updateReceivable(userId: string, id: string, dto: UpdateReceivableDto) {
    return this.planning.updateReceivable(userId, id, dto);
  }
  listReceivablePayments(userId: string, id: string, query: CursorQueryDto) {
    return this.planning.listReceivablePayments(userId, id, query);
  }
  updateLoan(userId: string, id: string, dto: UpdateLoanDto) {
    return this.planning.updateLoan(userId, id, dto, new Date());
  }
  listCategories(userId: string, type?: 'EXPENSE' | 'INCOME') {
    return this.catalog.listCategories(userId, type);
  }
  updateCategory(userId: string, id: string, dto: UpdateCategoryDto) {
    return this.catalog.updateCategory(userId, id, dto);
  }
  createCategory(userId: string, dto: CreateCategoryDto) {
    return this.catalog.createCategory(userId, dto);
  }
  deleteCategory(userId: string, id: string) {
    return this.catalog.deleteCategory(userId, id);
  }
  async listMerchants(userId: string) {
    const page = await this.merchants.list(userId, { limit: 50 });
    return page.items;
  }
  listMerchantPage(userId: string, query: ListMerchantsQueryDto) {
    return this.merchants.list(userId, query);
  }
  getMerchant(userId: string, id: string) {
    return this.merchants.get(userId, id);
  }
  suggestMerchant(
    userId: string,
    rawName: string | null | undefined,
    kind?: MerchantKind,
  ) {
    return this.merchants.suggest(userId, rawName, kind);
  }
  listMerchantDuplicates(userId: string, id: string) {
    return this.merchants.duplicates(userId, id);
  }
  createMerchant(userId: string, dto: CreateMerchantDto) {
    return this.merchants.create(userId, dto);
  }
  updateMerchant(userId: string, id: string, dto: UpdateMerchantDto) {
    return this.merchants.update(userId, id, dto);
  }
  deleteMerchant(userId: string, id: string) {
    return this.merchants.delete(userId, id);
  }
  deleteCardBalance(userId: string, cardId: string, currency: string) {
    return this.catalog.deleteCardBalance(userId, cardId, currency);
  }
  dismissMerchantDuplicate(userId: string, id: string, otherId: string) {
    return this.merchants.dismissDuplicate(userId, id, otherId);
  }
  undoDismissMerchantDuplicate(userId: string, id: string, otherId: string) {
    return this.merchants.undoDismissDuplicate(userId, id, otherId);
  }
  /** Los pares que el usuario marcó como «no es duplicado», por comercio. */
  dismissedMerchantPairs(userId: string) {
    return this.merchants.dismissedPairsByMerchant(userId);
  }
  async listSubscriptions(userId: string) {
    const [recurringPage, subscriptionPage] = await Promise.all([
      this.recurring.list(userId, { limit: 50 }),
      this.subscriptions.list(userId, { limit: 50 }),
    ]);
    return {
      subscriptions: subscriptionPage.items,
      recurring: recurringPage.items,
    };
  }
  listSubscriptionPage(
    userId: string,
    query: Parameters<SubscriptionsService['list']>[1],
  ) {
    return this.subscriptions.list(userId, query);
  }
  getSubscription(userId: string, id: string) {
    return this.subscriptions.get(userId, id);
  }
  listSubscriptionPayments(userId: string, id: string, query: CursorQueryDto) {
    return this.subscriptions.listPayments(userId, id, query);
  }
  getSubscriptionsBreakdown(userId: string, by: SubscriptionBreakdown) {
    return this.subscriptions.breakdown(userId, by);
  }
  getUpcomingSubscriptions(
    userId: string,
    query: UpcomingSubscriptionsQueryDto,
  ) {
    return this.subscriptions.upcoming(userId, query);
  }
  dismissAllSubscriptionAlerts(userId: string) {
    return this.subscriptions.dismissAllAlerts(userId);
  }
  pauseSubscription(userId: string, id: string) {
    return this.subscriptions.pause(userId, id);
  }
  resumeSubscription(userId: string, id: string) {
    return this.subscriptions.resume(userId, id);
  }
  listRecurringPatterns(userId: string, query: ListRecurringQueryDto) {
    return this.recurring.list(userId, query);
  }
  createRecurring(userId: string, dto: CreateRecurringDto) {
    return this.recurring.create(userId, dto);
  }
  getRecurringPattern(userId: string, id: string) {
    return this.recurring.get(userId, id);
  }
  updateRecurring(userId: string, id: string, dto: UpdateRecurringDto) {
    return this.recurring.update({ userId, id, dto });
  }
  getUpcomingRecurring(userId: string, query: UpcomingRecurringQueryDto) {
    return this.recurring.upcoming(userId, query);
  }
  getSubscriptionsSummary(userId: string) {
    return this.subscriptions.summary(userId);
  }
  getSubscriptionAlerts(userId: string) {
    return this.subscriptions.alerts(userId);
  }
  previewReconciliation(userId: string, dto: PreviewReconciliationDto) {
    return this.reconciliations.preview(userId, dto);
  }
  createReconciliation(userId: string, dto: CreateReconciliationDto) {
    return this.reconciliations.create(userId, dto);
  }
  listReconciliations(userId: string, query: ListReconciliationsQueryDto) {
    return this.reconciliations.list(userId, query);
  }
  getReconciliationStatus(userId: string, month: string) {
    return this.reconciliations.status(userId, month);
  }
  getBankCharges(
    userId: string,
    input: {
      from: Date;
      to: Date;
      groupBy?: BankChargesGroupBy;
    },
  ) {
    return this.reconciliations.bankCharges(userId, input);
  }
  createSubscription(
    userId: string,
    dto: Parameters<SubscriptionsService['create']>[1],
  ) {
    return this.subscriptions.create(userId, dto);
  }
  updateSubscription(userId: string, id: string, dto: UpdateSubscriptionDto) {
    return this.subscriptions.update(userId, id, dto);
  }
  updateTransfer(userId: string, legId: string, dto: UpdateTransferDto) {
    return this.updateTransferTx.execute(userId, legId, dto);
  }
  updateCardPayment(userId: string, legId: string, dto: UpdateCardPaymentDto) {
    return this.updateCardPaymentTx.execute(userId, legId, dto);
  }
  getOperationLegs(userId: string, legId: string) {
    return this.ledgerQueries.getOperationLegs(userId, legId);
  }
  confirmSubscriptionPayment(
    userId: string,
    subscriptionId: string,
    dto: Parameters<SubscriptionsService['recordManualPayment']>[2],
  ) {
    return this.subscriptions.recordManualPayment(userId, subscriptionId, dto);
  }
  confirmRecurring(userId: string, patternId: string) {
    return this.recurring.update({
      userId,
      id: patternId,
      dto: { status: 'CONFIRMED' },
    });
  }
  getSpendingByCategory(userId: string, dateFrom?: string, dateTo?: string) {
    return this.analytics.getSpendingByCategory(userId, dateFrom, dateTo);
  }
  dataBranches() {
    return this.wipeFinance.dataBranches();
  }
  countUserDataBranches(userId: string, branchIds: readonly string[]) {
    return this.wipeFinance.countBranches(userId, branchIds);
  }
  wipeUserDataBranches(
    userId: string,
    branchIds: readonly string[],
    options?: {
      balanceInstitutionId?: string;
    },
  ) {
    return this.wipeFinance.wipeBranches(userId, branchIds, options);
  }

  /** Lo que hay en la papelera: archivados y borrados pendientes. */
  getRecycleBin(userId: string, query: CursorQueryDto) {
    return this.recycleBin.get(userId, query);
  }

  /** Las entradas de la papelera que siguen pendientes, en una sola lectura. */
  pendingDeletions(
    userId: string,
    refs: readonly { kind: DeletionEntity; id: string }[],
  ): Promise<ReadonlyMap<string, PendingDeletion>> {
    return this.recycleBin.pendingDeletions(userId, refs);
  }

  /** Lo que un borrado se llevaría hoy, con las mismas reglas que el `DELETE`. */
  describeDeletion(
    userId: string,
    ref: { kind: DeletionImpactKind; id: string },
  ): Promise<DeletionImpact | null> {
    return this.deletionImpact.describe({ userId, kind: ref.kind, id: ref.id });
  }

  /** El mismo borrado de la ruta REST, con su cascada y sus validaciones. */
  deleteEntity(userId: string, ref: { kind: DeletionEntity; id: string }) {
    return this.deletionLifecycle.delete({
      userId,
      kind: ref.kind,
      id: ref.id,
    });
  }

  /** El mismo `POST .../restore` de la ruta REST. */
  restoreEntity(userId: string, ref: { kind: DeletionEntity; id: string }) {
    return this.deletionLifecycle.restore({
      userId,
      kind: ref.kind,
      id: ref.id,
      now: new Date(),
    });
  }

  /** Borra el posible duplicado y conserva el movimiento que queda. */
  mergeTransaction(userId: string, duplicateId: string, intoId: string) {
    return this.mergeTransactionTx.execute(userId, duplicateId, intoId);
  }

  /** Mueve los movimientos de un comercio a otro y borra el de origen. */
  mergeMerchants(userId: string, id: string, targetId: string) {
    return this.merchants.merge(userId, id, targetId);
  }

  merchantMergeImpact(
    userId: string,
    sourceId: string,
    targetId: string,
  ): Promise<MerchantMergeImpact | null> {
    return this.merchants.mergeImpact(userId, sourceId, targetId);
  }

  cancelSubscription(userId: string, id: string) {
    return this.subscriptions.cancel(userId, id);
  }

  /** Perdona la deuda de un cobro incobrable; no mueve dinero. */
  writeOffReceivable(
    userId: string,
    receivableId: string,
    command: { amount?: number; reason?: string },
  ) {
    return this.writeOffReceivableTx.execute({
      userId,
      receivableId,
      command,
      now: new Date(),
    });
  }

  getStatementImport(userId: string, importId: string) {
    return this.statementImports.getImport(userId, importId);
  }

  applyStatementImport(
    userId: string,
    importId: string,
    options: { adjust: boolean },
  ) {
    return this.statementImports.apply({
      userId,
      importId,
      adjust: options.adjust,
    });
  }

  updateStatementImportLine(
    userId: string,
    input: {
      importId: string;
      lineId: string;
      decision: 'MATCH' | 'CREATE' | 'IGNORE';
      transactionId?: string | null;
    },
  ) {
    return this.statementImports.updateLine({
      userId,
      importId: input.importId,
      lineId: input.lineId,
      decision: input.decision,
      transactionId: input.transactionId,
    });
  }

  discardStatementImport(userId: string, importId: string) {
    return this.statementImports.discard(userId, importId);
  }

  updateCardStatement(
    userId: string,
    input: {
      cardId: string;
      statementId: string;
      dto: UpdateCardStatementDto;
    },
  ) {
    return this.statements.updateStatement({
      userId,
      cardId: input.cardId,
      statementId: input.statementId,
      dto: input.dto,
    });
  }

  listImportReview(userId: string) {
    return this.importReviews.listForUser(userId);
  }

  getImportReview(userId: string, importId: string) {
    return this.importReviews.getForUser(userId, importId);
  }

  resolveImportReview(
    userId: string,
    importId: string,
    input: ResolveImportReviewInput,
  ) {
    return this.importReviews.resolve({ userId, importId, input });
  }

  getReconciliation(userId: string, id: string) {
    return this.reconciliations.get(userId, id);
  }

  deleteReconciliation(userId: string, id: string) {
    return this.reconciliations.remove(userId, id);
  }

  checkIntegrity(userId: string, target?: IntegrityTarget) {
    return this.integrity.check(userId, target);
  }

  recalculateIntegrity(userId: string, target: IntegrityTarget) {
    return this.integrity.recalculate(userId, target);
  }

  searchBrands(query: string) {
    return this.logos.search(query);
  }

  async lookupInstitution(userId: string, id: string) {
    const institutions = await this.catalog.lookupInstitutions(userId, [id]);
    return institutions.get(id) ?? null;
  }

  deleteMerchantLogo(userId: string, id: string) {
    return this.merchants.deleteLogo(userId, id);
  }
}
