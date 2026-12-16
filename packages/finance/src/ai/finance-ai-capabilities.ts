import { BadRequestException, Injectable } from '@nestjs/common';
import {
  AI_ENTITY_OPTION_TYPE,
  AiCapabilityError,
  defineAiAction,
  type AiCapabilityDefinition,
  type AiChoiceOption,
  type AiEntityOptionType,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { PrismaService } from '@personal-os/database';
import type { AiInvocationEntityRefType } from '@personal-os/core';
import { z } from 'zod';
import { AnalyticsService } from '../analytics/application/analytics.service';
import type { FinanceAiCapabilitiesPort } from '../contracts';
import { FinanceEntityLookupService } from '../entities/application/finance-entity-lookup.service';
import { toFinanceEntityContext } from '../entities/application/finance-entity-context';
import type { FinanceEntityType } from '../entities/domain/entity-reference';
// Import de valor, no `import type`: Nest resuelve la dependencia con los
// metadatos de diseño y un tipo borrado deja `Function` en el constructor.
import { FinanceFacade } from '../finance.facade';
import {
  balanceAdjustDefinition,
  balanceAdjustUndo,
  balanceAdjustUndoCheck,
  executeBalanceAdjust,
} from './finance-balance-adjust';
import {
  budgetOverviewDefinition,
  executeBudgetOverview,
} from './finance-budget-overview';
import {
  budgetCreateDefinition,
  budgetCreateUndo,
  budgetCreateUndoCheck,
  executeBudgetCreate,
} from './finance-budget-create';
import {
  budgetUpdateLimitDefinition,
  budgetUpdateLimitUndo,
  budgetUpdateLimitUndoCheck,
  budgetUpdateLimitUndoCheckBatch,
  executeBudgetUpdateLimit,
} from './finance-budget-update-limit';
import {
  accountListDefinition,
  cardListDefinition,
  categoryListDefinition,
  executeAccountList,
  executeCardList,
  executeCategoryList,
  executeInstitutionList,
  institutionListDefinition,
} from './finance-catalog-read';
import {
  accountGetDefinition,
  accountHistoryDefinition,
  cardGetDefinition,
  cardHistoryDefinition,
  currencyListDefinition,
  executeAccountGet,
  executeAccountHistory,
  executeCardGet,
  executeCardHistory,
  executeCurrencyList,
} from './finance-catalog-detail-read';
import {
  budgetGetDefinition,
  budgetTransactionsDefinition,
  executeBudgetGet,
  executeBudgetTransactions,
} from './finance-budget-detail-read';
import {
  entityLookupDefinition,
  executeEntityLookup,
  executeQuickEntryParse,
  quickEntryParseDefinition,
} from './finance-utility-read';
import {
  categoryCreateDefinition,
  categoryCreateUndo,
  categoryCreateUndoCheck,
  executeCategoryCreate,
} from './finance-category-create';
import { financeActionInput } from './finance-action-input';
import { currentMonth, monthWindow } from './finance-ai-dates';
import {
  cardPaymentCreateDefinition,
  executeCardPaymentCreate,
  executeTransferCreate,
  movementUndo,
  movementUndoCheck,
  transferCreateDefinition,
} from './finance-movement-writes';
import {
  executeSpendingByCategory,
  spendingByCategoryDefinition,
} from './finance-spending-by-category';
import {
  bankChargeListDefinition,
  executeBankChargeList,
  executeSpendingOverTime,
  executeWeeklySummary,
  spendingOverTimeDefinition,
  weeklySummaryDefinition,
} from './finance-analytics-read';
import {
  balanceSheetDefinition,
  executeBalanceSheet,
} from './finance-balance-sheet-read';
import {
  cardStatementGetDefinition,
  cardStatementListDefinition,
  executeCardStatementGet,
  executeCardStatementList,
} from './finance-statement-read';
import {
  executeMerchantDuplicates,
  executeMerchantGet,
  executeMerchantList,
  executeMerchantSuggest,
  merchantDuplicatesDefinition,
  merchantGetDefinition,
  merchantListDefinition,
  merchantSuggestDefinition,
} from './finance-merchant-read';
import {
  accountCreateDefinition,
  accountCreateUndo,
  accountCreateUndoCheck,
  accountUpdateDefinition,
  accountUpdateUndo,
  accountUpdateUndoCheck,
  executeAccountCreate,
  executeAccountUpdate,
  previewAccountCreate,
  previewAccountUpdate,
} from './finance-catalog-account-writes';
import {
  cardBalanceUpdateDefinition,
  cardCreateDefinition,
  cardCreateUndo,
  cardCreateUndoCheck,
  cardCreditLimitUndo,
  cardCreditLimitUndoCheck,
  cardCreditLimitUpdateDefinition,
  cardUpdateDefinition,
  cardUpdateUndo,
  cardUpdateUndoCheck,
  executeCardBalanceUpdate,
  executeCardCreate,
  executeCardCreditLimitUpdate,
  executeCardUpdate,
  previewCardBalanceUpdate,
  previewCardCreate,
  previewCardCreditLimitUpdate,
  previewCardUpdate,
} from './finance-catalog-card-writes';
import {
  categoryUpdateDefinition,
  categoryUpdateUndo,
  categoryUpdateUndoCheck,
  executeCategoryUpdate,
  executeInstitutionCreate,
  executeInstitutionUpdate,
  institutionCreateDefinition,
  institutionCreateUndo,
  institutionCreateUndoCheck,
  institutionUpdateDefinition,
  institutionUpdateUndo,
  institutionUpdateUndoCheck,
  previewCategoryUpdate,
  previewInstitutionCreate,
  previewInstitutionUpdate,
} from './finance-catalog-extra-writes';
import {
  executeMerchantDuplicateRestore,
  executeMerchantUpdate,
  merchantDuplicateRestoreDefinition,
  merchantDuplicateRestoreUndo,
  merchantDuplicateRestoreUndoCheck,
  merchantUpdateDefinition,
  merchantUpdateUndo,
  merchantUpdateUndoCheck,
  previewMerchantDuplicateRestore,
  previewMerchantUpdate,
} from './finance-merchant-update-writes';
import {
  budgetUpdateDefinition,
  budgetUpdateUndo,
  budgetUpdateUndoCheck,
  executeBudgetUpdate,
  previewBudgetUpdate,
} from './finance-budget-update';
import {
  executeLoanCreate,
  executeLoanUpdate,
  executeReceivableCreate,
  executeReceivableUpdate,
  loanCreateDefinition,
  loanUpdateDefinition,
  loanUpdateUndo,
  loanUpdateUndoCheck,
  previewLoanCreate,
  previewLoanUpdate,
  previewReceivableCreate,
  previewReceivableUpdate,
  receivableCreateDefinition,
  receivableCreateUndo,
  receivableCreateUndoCheck,
  receivableUpdateDefinition,
  receivableUpdateUndo,
  receivableUpdateUndoCheck,
} from './finance-planning-mutations';
import {
  executeRecurringCreate,
  executeRecurringUpdate,
  previewRecurringCreate,
  previewRecurringUpdate,
  recurringCreateDefinition,
  recurringCreateUndo,
  recurringCreateUndoCheck,
  recurringUpdateDefinition,
  recurringUpdateUndo,
  recurringUpdateUndoCheck,
} from './finance-recurring-writes';
import {
  executeSubscriptionCreate,
  executeSubscriptionUpdate,
  previewSubscriptionCreate,
  previewSubscriptionUpdate,
  subscriptionCreateDefinition,
  subscriptionCreateUndo,
  subscriptionCreateUndoCheck,
  subscriptionUpdateDefinition,
  subscriptionUpdateUndo,
  subscriptionUpdateUndoCheck,
} from './finance-subscription-mutations';
import {
  cardPaymentUpdateDefinition,
  executeCardPaymentUpdate,
  executeTransferUpdate,
  previewCardPaymentUpdate,
  previewTransferUpdate,
  transferUpdateDefinition,
} from './finance-movement-update-writes';
import {
  executeMerchantCreate,
  executeMerchantDuplicateDismiss,
  merchantCreateDefinition,
  merchantCreateUndo,
  merchantCreateUndoCheck,
  merchantDuplicateDismissDefinition,
  merchantDuplicateUndo,
  merchantDuplicateUndoCheck,
} from './finance-merchant-writes';
import {
  executeRecurringList,
  recurringListDefinition,
} from './finance-recurring-read';
import {
  executeSubscriptionAlertList,
  executeSubscriptionGet,
  executeSubscriptionList,
  executeSubscriptionPayments,
  executeSubscriptionSummary,
  executeSubscriptionUpcoming,
  subscriptionAlertListDefinition,
  subscriptionGetDefinition,
  subscriptionListDefinition,
  subscriptionPaymentsDefinition,
  subscriptionSummaryDefinition,
  subscriptionUpcomingDefinition,
} from './finance-subscription-read';
import {
  executeSubscriptionAlertDismiss,
  executeSubscriptionPause,
  executeSubscriptionPayment,
  executeSubscriptionResume,
  subscriptionAlertDismissDefinition,
  subscriptionPauseDefinition,
  subscriptionPauseUndo,
  subscriptionPauseUndoCheck,
  subscriptionPaymentDefinition,
  subscriptionResumeDefinition,
  subscriptionResumeUndo,
  subscriptionResumeUndoCheck,
} from './finance-subscription-writes';
import {
  executeTransactionConfirm,
  transactionConfirmDefinition,
  transactionConfirmUndo,
  transactionConfirmUndoCheck,
} from './finance-transaction-confirm';
import {
  executeTransactionCreate,
  transactionCreateDefinition,
  transactionCreateUndo,
  transactionCreateUndoCheck,
} from './finance-transaction-create';
import {
  executeTransactionGet,
  executeTransactionList,
  transactionGetDefinition,
  transactionListDefinition,
} from './finance-transaction-read';
import {
  executeTransactionUpdate,
  transactionUpdateDefinition,
  transactionUpdateUndo,
  transactionUpdateUndoCheck,
} from './finance-transaction-update';
import {
  executeSavingsGoalAllocations,
  executeSavingsGoalGet,
  executeSavingsGoalList,
  savingsGoalAllocationsDefinition,
  savingsGoalGetDefinition,
  savingsGoalListDefinition,
} from './finance-savings-goal-read';
import {
  executeSavingsGoalCreate,
  savingsGoalCreateDefinition,
  savingsGoalCreateUndo,
  savingsGoalCreateUndoCheck,
} from './finance-savings-goal-create';
import {
  executeSavingsGoalUpdate,
  savingsGoalUpdateDefinition,
  savingsGoalUpdateUndo,
  savingsGoalUpdateUndoCheck,
} from './finance-savings-goal-update';
import {
  executeSavingsGoalAllocate,
  savingsGoalAllocateDefinition,
  savingsGoalAllocateUndo,
  savingsGoalAllocateUndoCheck,
} from './finance-savings-goal-allocate';
import {
  executeLoanGet,
  executeLoanInstallments,
  executeLoanList,
  executeLoanPrepaymentPreview,
  executeLoanSchedule,
  loanGetDefinition,
  loanInstallmentsDefinition,
  loanListDefinition,
  loanPrepaymentPreviewDefinition,
  loanScheduleDefinition,
} from './finance-loan-read';
import {
  executeLoanPayInstallment,
  loanPayInstallmentDefinition,
} from './finance-loan-pay-installment';
import { executeLoanPrepay, loanPrepayDefinition } from './finance-loan-prepay';
import {
  executeReceivableGet,
  executeReceivableList,
  receivableGetDefinition,
  receivableListDefinition,
} from './finance-receivable-read';
import {
  executeReceivablePayment,
  receivablePaymentDefinition,
} from './finance-receivable-payment';
import {
  executeTransactionLink,
  transactionLinkDefinition,
  transactionLinkUndo,
  transactionLinkUndoCheck,
} from './finance-transaction-link';
import { entityDeleteDefinitions } from './finance-entity-deletions';
import { cardBalanceDeleteDefinition } from './finance-card-balance-delete';
import { receivableCreditApplyDefinition } from './finance-receivable-credit';
import { savingsGoalAllocationDeleteDefinition } from './finance-savings-goal-allocation-delete';
import { transactionStatusDefinitions } from './finance-transaction-status';
import { transferWriteDefinitions } from './finance-transfer-writes';
import {
  recycleBinListDefinition,
  recycleBinRestoreDefinition,
} from './finance-recycle-bin';
import { transactionDestructiveDefinitions } from './finance-transaction-destructive';
import { statementImportApplyDefinition } from './finance-statement-import-apply';
import { merchantMergeDefinition } from './finance-merchant-writes';
import { subscriptionCancelDefinition } from './finance-subscription-writes';
import { receivableWriteOffDefinition } from './finance-receivable-write-off';
import {
  reconciliationCreateDefinition,
  reconciliationPreviewDefinition,
} from './finance-reconciliation';
import {
  reconciliationDeleteDefinition,
  reconciliationGetDefinition,
  reconciliationListDefinition,
  reconciliationStatusDefinition,
} from './finance-reconciliation-ops';
import {
  cardStatementUpdateDefinition,
  statementImportDiscardDefinition,
  statementImportGetDefinition,
  statementImportLineUpdateDefinition,
  statementImportUploadDefinitions,
} from './finance-statement-imports-ai';
import {
  importReviewListDefinition,
  importReviewResolveDefinition,
} from './finance-import-review-ai';
import {
  integrityCheckDefinition,
  integrityRecalculateDefinition,
} from './finance-integrity-ai';
import {
  brandSearchDefinition,
  institutionLogoSetDefinition,
  merchantLogoDeleteDefinition,
  merchantLogoSetDefinition,
  subscriptionLogoSetDefinition,
} from './finance-logos-ai';

const monthlySummaryInput = z
  .object({
    month: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .describe('Mes local en formato AAAA-MM.'),
  })
  .strict();

/** Tope de opciones que una pregunta ofrece; más es una lista que nadie lee. */
const ENTITY_OPTION_LIMIT = 20;

/** Solo id y nombre: ni saldos, ni números de cuenta o tarjeta. */
function toNamedOptions(
  rows: readonly { id: string; name?: string | null }[],
): readonly AiChoiceOption[] {
  return rows
    .flatMap((row) => {
      const label = row.name?.trim();
      return label ? [{ value: row.id, label }] : [];
    })
    .slice(0, ENTITY_OPTION_LIMIT);
}

const financeEntityTypeByInvocationType: Record<
  AiInvocationEntityRefType,
  FinanceEntityType
> = {
  transaction: 'transaction',
  account: 'account',
  card: 'card',
  loan: 'loan',
  budget: 'budget',
  savings_goal: 'savingsGoal',
  receivable: 'receivable',
  subscription: 'subscription',
  merchant: 'merchant',
  category: 'category',
  institution: 'institution',
};

@Injectable()
export class FinanceAiCapabilities implements FinanceAiCapabilitiesPort {
  readonly moduleSlug = 'finance';

  constructor(
    private readonly analytics: AnalyticsService,
    private readonly prisma: PrismaService,
    private readonly entities: FinanceEntityLookupService,
    private readonly facade: FinanceFacade,
  ) {}

  describe(): readonly AiCapabilityDefinition[] {
    return [...this.readDefinitions(), ...this.writeDefinitions()];
  }

  /** Lecturas: no confirman ni declaran inversa. */
  private readDefinitions(): readonly AiCapabilityDefinition[] {
    return [
      this.monthlySummaryDefinition(),
      budgetOverviewDefinition({
        handler: (ctx, args) => this.runBudgetOverview(ctx, args),
      }),
      transactionListDefinition({
        handler: (ctx, args) => this.runTransactionList(ctx, args),
      }),
      transactionGetDefinition({
        handler: (ctx, args) =>
          executeTransactionGet({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      accountListDefinition({
        handler: (ctx, args) =>
          executeAccountList({ facade: this.facade, userId: ctx.userId, args }),
      }),
      cardListDefinition({
        handler: (ctx, args) =>
          executeCardList({ facade: this.facade, userId: ctx.userId, args }),
      }),
      categoryListDefinition({
        handler: (ctx, args) =>
          executeCategoryList({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      spendingByCategoryDefinition({
        handler: async (ctx, args) =>
          executeSpendingByCategory({
            facade: this.facade,
            userId: ctx.userId,
            timeZone: await this.userTimeZone(ctx.userId),
            now: new Date(),
            args,
          }),
      }),
      institutionListDefinition({
        handler: (ctx, args) =>
          executeInstitutionList({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      subscriptionListDefinition({
        handler: (ctx, args) =>
          executeSubscriptionList({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      subscriptionSummaryDefinition({
        handler: (ctx, args) =>
          executeSubscriptionSummary({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      subscriptionUpcomingDefinition({
        handler: (ctx, args) =>
          executeSubscriptionUpcoming({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      subscriptionAlertListDefinition({
        handler: (ctx) =>
          executeSubscriptionAlertList({
            facade: this.facade,
            userId: ctx.userId,
          }),
      }),
      recurringListDefinition({
        handler: (ctx, args) =>
          executeRecurringList({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      merchantListDefinition({
        handler: (ctx, args) =>
          executeMerchantList({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      spendingOverTimeDefinition({
        handler: async (ctx, args) =>
          executeSpendingOverTime({
            facade: this.facade,
            userId: ctx.userId,
            timeZone: await this.userTimeZone(ctx.userId),
            now: new Date(),
            args,
          }),
      }),
      weeklySummaryDefinition({
        handler: (ctx, args) =>
          executeWeeklySummary({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      bankChargeListDefinition({
        handler: async (ctx, args) =>
          executeBankChargeList({
            facade: this.facade,
            userId: ctx.userId,
            timeZone: await this.userTimeZone(ctx.userId),
            now: new Date(),
            args,
          }),
      }),
      balanceSheetDefinition({
        handler: (ctx) =>
          executeBalanceSheet({
            facade: this.facade,
            userId: ctx.userId,
          }),
      }),
      cardStatementListDefinition({
        handler: (ctx, args) =>
          executeCardStatementList({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      cardStatementGetDefinition({
        handler: (ctx, args) =>
          executeCardStatementGet({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      recycleBinListDefinition({ facade: this.facade }),
      reconciliationPreviewDefinition({ facade: this.facade }),
      ...this.detailReadDefinitions(),
      statementImportGetDefinition({ facade: this.facade }),
      importReviewListDefinition({ facade: this.facade }),
      reconciliationStatusDefinition({ facade: this.facade }),
      reconciliationListDefinition({ facade: this.facade }),
      reconciliationGetDefinition({ facade: this.facade }),
      integrityCheckDefinition({ facade: this.facade }),
      brandSearchDefinition({ facade: this.facade }),
    ];
  }

  /** Tanda 1 de cobertura: detalle y lecturas básicas de Finanzas (#712). */
  private detailReadDefinitions(): readonly AiCapabilityDefinition[] {
    return [
      accountGetDefinition({
        handler: (ctx, args) =>
          executeAccountGet({ facade: this.facade, userId: ctx.userId, args }),
      }),
      accountHistoryDefinition({
        handler: (ctx, args) =>
          executeAccountHistory({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      cardGetDefinition({
        handler: (ctx, args) =>
          executeCardGet({ facade: this.facade, userId: ctx.userId, args }),
      }),
      cardHistoryDefinition({
        handler: (ctx, args) =>
          executeCardHistory({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      currencyListDefinition({
        handler: () => executeCurrencyList({ facade: this.facade }),
      }),
      budgetGetDefinition({
        handler: (ctx, args) =>
          executeBudgetGet({ facade: this.facade, userId: ctx.userId, args }),
      }),
      budgetTransactionsDefinition({
        handler: (ctx, args) =>
          executeBudgetTransactions({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      entityLookupDefinition({
        handler: (ctx, args) =>
          executeEntityLookup({
            entities: this.entities,
            userId: ctx.userId,
            args,
          }),
      }),
      quickEntryParseDefinition({
        handler: (ctx, args) =>
          executeQuickEntryParse({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      merchantSuggestDefinition({
        handler: (ctx, args) =>
          executeMerchantSuggest({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      merchantGetDefinition({
        handler: (ctx, args) =>
          executeMerchantGet({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      merchantDuplicatesDefinition({
        handler: (ctx, args) =>
          executeMerchantDuplicates({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      loanGetDefinition({
        handler: (ctx, args) =>
          executeLoanGet({ facade: this.facade, userId: ctx.userId, args }),
      }),
      loanInstallmentsDefinition({
        handler: (ctx, args) =>
          executeLoanInstallments({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      savingsGoalGetDefinition({
        handler: (ctx, args) =>
          executeSavingsGoalGet({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      savingsGoalAllocationsDefinition({
        handler: (ctx, args) =>
          executeSavingsGoalAllocations({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      subscriptionGetDefinition({
        handler: (ctx, args) =>
          executeSubscriptionGet({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      subscriptionPaymentsDefinition({
        handler: (ctx, args) =>
          executeSubscriptionPayments({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
    ];
  }

  /** Escrituras: cada una declara quién confirma y cómo se deshace. */
  private writeDefinitions(): readonly AiCapabilityDefinition[] {
    return [
      budgetUpdateLimitDefinition({
        handler: (ctx, args) => this.runBudgetUpdateLimit(ctx, args),
        undo: budgetUpdateLimitUndo({ facade: this.facade }),
        undoCheck: budgetUpdateLimitUndoCheck({ facade: this.facade }),
        undoCheckBatch: budgetUpdateLimitUndoCheckBatch({
          facade: this.facade,
        }),
      }),
      transactionCreateDefinition({
        handler: async (ctx, args) =>
          executeTransactionCreate({
            facade: this.facade,
            userId: ctx.userId,
            timeZone: await this.userTimeZone(ctx.userId),
            now: new Date(),
            args,
          }),
        undo: transactionCreateUndo({ facade: this.facade }),
        undoCheck: transactionCreateUndoCheck({ facade: this.facade }),
      }),
      transactionUpdateDefinition({
        handler: (ctx, args) =>
          executeTransactionUpdate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        undo: transactionUpdateUndo({ facade: this.facade }),
        undoCheck: transactionUpdateUndoCheck({ facade: this.facade }),
      }),
      transactionConfirmDefinition({
        handler: (ctx, args) =>
          executeTransactionConfirm({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        undo: transactionConfirmUndo({ facade: this.facade }),
        undoCheck: transactionConfirmUndoCheck({ facade: this.facade }),
      }),
      transferCreateDefinition({
        handler: async (ctx, args) =>
          executeTransferCreate({
            facade: this.facade,
            userId: ctx.userId,
            timeZone: await this.userTimeZone(ctx.userId),
            now: new Date(),
            args,
          }),
        undo: movementUndo({ facade: this.facade }),
        undoCheck: movementUndoCheck({ facade: this.facade }),
      }),
      cardPaymentCreateDefinition({
        handler: async (ctx, args) =>
          executeCardPaymentCreate({
            facade: this.facade,
            userId: ctx.userId,
            timeZone: await this.userTimeZone(ctx.userId),
            now: new Date(),
            args,
          }),
        undo: movementUndo({ facade: this.facade }),
        undoCheck: movementUndoCheck({ facade: this.facade }),
      }),
      balanceAdjustDefinition({
        handler: (ctx, args) =>
          executeBalanceAdjust({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        undo: balanceAdjustUndo({ facade: this.facade }),
        undoCheck: balanceAdjustUndoCheck({ facade: this.facade }),
      }),
      categoryCreateDefinition({
        handler: (ctx, args) =>
          executeCategoryCreate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        undo: categoryCreateUndo({ facade: this.facade }),
        undoCheck: categoryCreateUndoCheck({ facade: this.facade }),
      }),
      budgetCreateDefinition({
        handler: (ctx, args) =>
          executeBudgetCreate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        undo: budgetCreateUndo({ facade: this.facade }),
        undoCheck: budgetCreateUndoCheck({ facade: this.facade }),
      }),
      savingsGoalListDefinition({
        handler: (ctx, args) =>
          executeSavingsGoalList({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      savingsGoalCreateDefinition({
        handler: (ctx, args) =>
          executeSavingsGoalCreate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        undo: savingsGoalCreateUndo({ facade: this.facade }),
        undoCheck: savingsGoalCreateUndoCheck({ facade: this.facade }),
      }),
      savingsGoalUpdateDefinition({
        handler: (ctx, args) =>
          executeSavingsGoalUpdate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        undo: savingsGoalUpdateUndo({ facade: this.facade }),
        undoCheck: savingsGoalUpdateUndoCheck({ facade: this.facade }),
      }),
      savingsGoalAllocateDefinition({
        handler: (ctx, args) =>
          executeSavingsGoalAllocate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        undo: savingsGoalAllocateUndo({ facade: this.facade }),
        undoCheck: savingsGoalAllocateUndoCheck({ facade: this.facade }),
      }),
      loanListDefinition({
        handler: (ctx, args) =>
          executeLoanList({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      loanScheduleDefinition({
        handler: (ctx, args) =>
          executeLoanSchedule({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      loanPrepaymentPreviewDefinition({
        handler: (ctx, args) =>
          executeLoanPrepaymentPreview({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      loanPayInstallmentDefinition({
        handler: (ctx, args) =>
          executeLoanPayInstallment({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      loanPrepayDefinition({
        handler: (ctx, args) =>
          executeLoanPrepay({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      receivableListDefinition({
        handler: (ctx, args) =>
          executeReceivableList({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      receivableGetDefinition({
        handler: (ctx, args) =>
          executeReceivableGet({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      receivablePaymentDefinition({
        handler: async (ctx, args) =>
          executeReceivablePayment({
            facade: this.facade,
            userId: ctx.userId,
            timeZone: await this.userTimeZone(ctx.userId),
            now: new Date(),
            args,
          }),
      }),
      transactionLinkDefinition({
        handler: (ctx, args) =>
          executeTransactionLink({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        undo: transactionLinkUndo({ facade: this.facade }),
        undoCheck: transactionLinkUndoCheck({ facade: this.facade }),
      }),
      subscriptionPauseDefinition({
        handler: (ctx, args) =>
          executeSubscriptionPause({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        undo: subscriptionPauseUndo({ facade: this.facade }),
        undoCheck: subscriptionPauseUndoCheck({ facade: this.facade }),
      }),
      subscriptionResumeDefinition({
        handler: (ctx, args) =>
          executeSubscriptionResume({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        undo: subscriptionResumeUndo({ facade: this.facade }),
        undoCheck: subscriptionResumeUndoCheck({ facade: this.facade }),
      }),
      subscriptionAlertDismissDefinition({
        handler: (ctx) =>
          executeSubscriptionAlertDismiss({
            facade: this.facade,
            userId: ctx.userId,
          }),
      }),
      subscriptionPaymentDefinition({
        handler: (ctx, args) =>
          executeSubscriptionPayment({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
      }),
      merchantCreateDefinition({
        handler: (ctx, args) =>
          executeMerchantCreate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        undo: merchantCreateUndo({ facade: this.facade }),
        undoCheck: merchantCreateUndoCheck({ facade: this.facade }),
      }),
      merchantDuplicateDismissDefinition({
        handler: (ctx, args) =>
          executeMerchantDuplicateDismiss({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        undo: merchantDuplicateUndo({ facade: this.facade }),
        undoCheck: merchantDuplicateUndoCheck({ facade: this.facade }),
      }),
      ...entityDeleteDefinitions({ facade: this.facade }),
      recycleBinRestoreDefinition({ facade: this.facade }),
      ...transactionDestructiveDefinitions({ facade: this.facade }),
      statementImportApplyDefinition({ facade: this.facade }),
      merchantMergeDefinition({ facade: this.facade }),
      subscriptionCancelDefinition({ facade: this.facade }),
      receivableWriteOffDefinition({ facade: this.facade }),
      reconciliationCreateDefinition({ facade: this.facade }),
      ...statementImportUploadDefinitions({ facade: this.facade }),
      statementImportLineUpdateDefinition({ facade: this.facade }),
      statementImportDiscardDefinition({ facade: this.facade }),
      cardStatementUpdateDefinition({ facade: this.facade }),
      importReviewResolveDefinition({ facade: this.facade }),
      reconciliationDeleteDefinition({ facade: this.facade }),
      integrityRecalculateDefinition({ facade: this.facade }),
      institutionLogoSetDefinition({ facade: this.facade }),
      merchantLogoSetDefinition({ facade: this.facade }),
      merchantLogoDeleteDefinition({ facade: this.facade }),
      subscriptionLogoSetDefinition({ facade: this.facade }),
      ...this.catalogWriteDefinitions(),
      ...this.planningWriteDefinitions(),
      ...this.recurringSubscriptionWriteDefinitions(),
      ...transferWriteDefinitions({ facade: this.facade }),
      ...transactionStatusDefinitions({ facade: this.facade }),
      cardBalanceDeleteDefinition({ facade: this.facade }),
      receivableCreditApplyDefinition({ facade: this.facade }),
      savingsGoalAllocationDeleteDefinition({ facade: this.facade }),
    ];
  }

  /** Tanda 2: altas y ediciones del catálogo para el agente. */
  private catalogWriteDefinitions(): readonly AiCapabilityDefinition[] {
    return [
      accountCreateDefinition({
        handler: (ctx, args) =>
          executeAccountCreate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewAccountCreate({ facade: this.facade, ctx, args }),
        undo: accountCreateUndo({ facade: this.facade }),
        undoCheck: accountCreateUndoCheck({ facade: this.facade }),
      }),
      accountUpdateDefinition({
        handler: (ctx, args) =>
          executeAccountUpdate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewAccountUpdate({ facade: this.facade, ctx, args }),
        undo: accountUpdateUndo({ facade: this.facade }),
        undoCheck: accountUpdateUndoCheck({ facade: this.facade }),
      }),
      cardCreateDefinition({
        handler: (ctx, args) =>
          executeCardCreate({ facade: this.facade, userId: ctx.userId, args }),
        preview: (ctx, args) =>
          previewCardCreate({ facade: this.facade, ctx, args }),
        undo: cardCreateUndo({ facade: this.facade }),
        undoCheck: cardCreateUndoCheck({ facade: this.facade }),
      }),
      cardUpdateDefinition({
        handler: (ctx, args) =>
          executeCardUpdate({ facade: this.facade, userId: ctx.userId, args }),
        preview: (ctx, args) =>
          previewCardUpdate({ facade: this.facade, ctx, args }),
        undo: cardUpdateUndo({ facade: this.facade }),
        undoCheck: cardUpdateUndoCheck({ facade: this.facade }),
      }),
      cardBalanceUpdateDefinition({
        handler: (ctx, args) =>
          executeCardBalanceUpdate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewCardBalanceUpdate({ facade: this.facade, ctx, args }),
      }),
      cardCreditLimitUpdateDefinition({
        handler: (ctx, args) =>
          executeCardCreditLimitUpdate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewCardCreditLimitUpdate({ facade: this.facade, ctx, args }),
        undo: cardCreditLimitUndo({ facade: this.facade }),
        undoCheck: cardCreditLimitUndoCheck({ facade: this.facade }),
      }),
      categoryUpdateDefinition({
        handler: (ctx, args) =>
          executeCategoryUpdate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewCategoryUpdate({ facade: this.facade, ctx, args }),
        undo: categoryUpdateUndo({ facade: this.facade }),
        undoCheck: categoryUpdateUndoCheck({ facade: this.facade }),
      }),
      institutionCreateDefinition({
        handler: (ctx, args) =>
          executeInstitutionCreate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewInstitutionCreate({ facade: this.facade, ctx, args }),
        undo: institutionCreateUndo({ facade: this.facade }),
        undoCheck: institutionCreateUndoCheck({ facade: this.facade }),
      }),
      institutionUpdateDefinition({
        handler: (ctx, args) =>
          executeInstitutionUpdate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewInstitutionUpdate({ facade: this.facade, ctx, args }),
        undo: institutionUpdateUndo({ facade: this.facade }),
        undoCheck: institutionUpdateUndoCheck({ facade: this.facade }),
      }),
      merchantUpdateDefinition({
        handler: (ctx, args) =>
          executeMerchantUpdate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewMerchantUpdate({ facade: this.facade, ctx, args }),
        undo: merchantUpdateUndo({ facade: this.facade }),
        undoCheck: merchantUpdateUndoCheck({ facade: this.facade }),
      }),
      merchantDuplicateRestoreDefinition({
        handler: (ctx, args) =>
          executeMerchantDuplicateRestore({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewMerchantDuplicateRestore({ facade: this.facade, ctx, args }),
        undo: merchantDuplicateRestoreUndo({ facade: this.facade }),
        undoCheck: merchantDuplicateRestoreUndoCheck({ facade: this.facade }),
      }),
      budgetUpdateDefinition({
        handler: (ctx, args) =>
          executeBudgetUpdate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewBudgetUpdate({ facade: this.facade, ctx, args }),
        undo: budgetUpdateUndo({ facade: this.facade }),
        undoCheck: budgetUpdateUndoCheck({ facade: this.facade }),
      }),
    ];
  }

  /** Tanda 2: préstamos, cobros y los movimientos que se editan. */
  private planningWriteDefinitions(): readonly AiCapabilityDefinition[] {
    return [
      loanCreateDefinition({
        handler: (ctx, args) =>
          executeLoanCreate({ facade: this.facade, userId: ctx.userId, args }),
        preview: (ctx, args) =>
          previewLoanCreate({ facade: this.facade, ctx, args }),
      }),
      loanUpdateDefinition({
        handler: (ctx, args) =>
          executeLoanUpdate({ facade: this.facade, userId: ctx.userId, args }),
        preview: (ctx, args) =>
          previewLoanUpdate({ facade: this.facade, ctx, args }),
        undo: loanUpdateUndo({ facade: this.facade }),
        undoCheck: loanUpdateUndoCheck({ facade: this.facade }),
      }),
      receivableCreateDefinition({
        handler: (ctx, args) =>
          executeReceivableCreate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewReceivableCreate({ facade: this.facade, ctx, args }),
        undo: receivableCreateUndo({ facade: this.facade }),
        undoCheck: receivableCreateUndoCheck({ facade: this.facade }),
      }),
      receivableUpdateDefinition({
        handler: (ctx, args) =>
          executeReceivableUpdate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewReceivableUpdate({ facade: this.facade, ctx, args }),
        undo: receivableUpdateUndo({ facade: this.facade }),
        undoCheck: receivableUpdateUndoCheck({ facade: this.facade }),
      }),
      transferUpdateDefinition({
        handler: async (ctx, args) =>
          executeTransferUpdate({
            facade: this.facade,
            userId: ctx.userId,
            timeZone: await this.userTimeZone(ctx.userId),
            now: new Date(),
            args,
          }),
        preview: (ctx, args) =>
          previewTransferUpdate({ facade: this.facade, ctx, args }),
      }),
      cardPaymentUpdateDefinition({
        handler: async (ctx, args) =>
          executeCardPaymentUpdate({
            facade: this.facade,
            userId: ctx.userId,
            timeZone: await this.userTimeZone(ctx.userId),
            now: new Date(),
            args,
          }),
        preview: (ctx, args) =>
          previewCardPaymentUpdate({ facade: this.facade, ctx, args }),
      }),
    ];
  }

  /** Tanda 2: recurrentes y suscripciones del agente. */
  private recurringSubscriptionWriteDefinitions(): readonly AiCapabilityDefinition[] {
    return [
      recurringCreateDefinition({
        handler: (ctx, args) =>
          executeRecurringCreate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewRecurringCreate({ facade: this.facade, ctx, args }),
        undo: recurringCreateUndo({ facade: this.facade }),
        undoCheck: recurringCreateUndoCheck({ facade: this.facade }),
      }),
      recurringUpdateDefinition({
        handler: (ctx, args) =>
          executeRecurringUpdate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewRecurringUpdate({ facade: this.facade, ctx, args }),
        undo: recurringUpdateUndo({ facade: this.facade }),
        undoCheck: recurringUpdateUndoCheck({ facade: this.facade }),
      }),
      subscriptionCreateDefinition({
        handler: (ctx, args) =>
          executeSubscriptionCreate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewSubscriptionCreate({ facade: this.facade, ctx, args }),
        undo: subscriptionCreateUndo({ facade: this.facade }),
        undoCheck: subscriptionCreateUndoCheck({ facade: this.facade }),
      }),
      subscriptionUpdateDefinition({
        handler: (ctx, args) =>
          executeSubscriptionUpdate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        preview: (ctx, args) =>
          previewSubscriptionUpdate({ facade: this.facade, ctx, args }),
        undo: subscriptionUpdateUndo({ facade: this.facade }),
        undoCheck: subscriptionUpdateUndoCheck({ facade: this.facade }),
      }),
    ];
  }

  private monthlySummaryDefinition(): AiCapabilityDefinition {
    return defineAiAction({
      id: 'finance_monthly_summary',
      moduleSlug: this.moduleSlug,
      title: 'Consultar el resumen del mes',
      version: 1,
      description:
        'Devuelve ingresos, gastos y flujo neto confirmados del mes solicitado en la moneda base del usuario.',
      input: financeActionInput(monthlySummaryInput),
      outputSchema: {
        type: 'object',
        properties: {
          month: { type: 'string' },
          baseCurrency: { type: 'string' },
          income: { type: 'string' },
          expenses: { type: 'string' },
          cashFlow: { type: 'string' },
        },
        required: ['month', 'baseCurrency', 'income', 'expenses', 'cashFlow'],
        additionalProperties: false,
      },
      effect: 'READ',
      handler: (ctx, args) => this.runMonthlySummary(ctx, args),
      validateOutput(value) {
        const output =
          value && typeof value === 'object' && !Array.isArray(value)
            ? (value as Record<string, unknown>)
            : null;
        if (
          !output ||
          typeof output.month !== 'string' ||
          typeof output.baseCurrency !== 'string' ||
          typeof output.income !== 'string' ||
          typeof output.expenses !== 'string' ||
          typeof output.cashFlow !== 'string'
        ) {
          throw new Error('Finance monthly summary output is invalid');
        }
        return output as JsonObject;
      },
    });
  }

  async isAvailable(ctx: AiExecutionContext): Promise<boolean> {
    const enabled = await this.prisma.userModule.findFirst({
      where: {
        userId: ctx.userId,
        isEnabled: true,
        module: { slug: this.moduleSlug },
      },
      select: { id: true },
    });
    return Boolean(enabled);
  }

  async readContext(ctx: AiExecutionContext): Promise<JsonObject> {
    const available = await this.isAvailable(ctx);
    if (!available) {
      return { available: false };
    }
    const [timeZone, baseCurrency] = await Promise.all([
      this.userTimeZone(ctx.userId),
      this.facade.getBaseCurrency(ctx.userId),
    ]);
    return {
      available: true,
      timeZone,
      currentMonth: currentMonth(timeZone, new Date()),
      baseCurrency,
    };
  }

  private async userTimeZone(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    return user?.timezone ?? 'America/Santo_Domingo';
  }

  async resolveEntity(
    ctx: AiExecutionContext,
    ref: { type: string; id: string },
  ): Promise<JsonObject | null> {
    if (!Object.hasOwn(financeEntityTypeByInvocationType, ref.type)) {
      throw new BadRequestException(
        `Tipo de entidad no soportado: ${ref.type}`,
      );
    }
    const type =
      financeEntityTypeByInvocationType[ref.type as AiInvocationEntityRefType];
    const [entity] = await this.entities.lookup(ctx.userId, [
      { type, id: ref.id },
    ]);
    if (entity === null || entity === undefined) {
      return null;
    }
    return toFinanceEntityContext({ type: ref.type, id: ref.id, entity });
  }

  async listEntityOptions(
    ctx: AiExecutionContext,
    entityType: AiEntityOptionType,
  ): Promise<readonly AiChoiceOption[] | null> {
    switch (entityType) {
      case AI_ENTITY_OPTION_TYPE.ACCOUNT:
        return toNamedOptions(await this.facade.listAccounts(ctx.userId));
      case AI_ENTITY_OPTION_TYPE.CARD:
        return toNamedOptions(await this.facade.listCards(ctx.userId));
      case AI_ENTITY_OPTION_TYPE.CATEGORY:
        return toNamedOptions(await this.facade.listCategories(ctx.userId));
      case AI_ENTITY_OPTION_TYPE.INSTITUTION: {
        const page = await this.facade.listInstitutions(
          ctx.userId,
          ENTITY_OPTION_LIMIT,
        );
        return toNamedOptions(page.items);
      }
      default:
        return null;
    }
  }

  /**
   * El registry ejecuta el manejador declarado de cada acción; esta ruta queda
   * para quien llame al proveedor directamente y valida igual que la definición.
   */
  async execute(
    ctx: AiExecutionContext,
    capabilityId: string,
    args: unknown,
  ): Promise<JsonObject> {
    const definition = this.describe().find(
      (candidate) => candidate.id === capabilityId,
    );
    if (!definition?.handler) {
      throw new AiCapabilityError(
        'CAPABILITY_NOT_FOUND',
        `Unknown finance capability ${capabilityId}`,
        { capabilityId },
      );
    }
    const output = await definition.handler(
      ctx,
      definition.validateInput(args),
    );
    if (
      output === null ||
      typeof output !== 'object' ||
      Array.isArray(output)
    ) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_OUTPUT',
        `Finance capability ${capabilityId} must return an object`,
        { capabilityId },
      );
    }
    return output;
  }

  private async runTransactionList(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    return executeTransactionList({
      facade: this.facade,
      userId: ctx.userId,
      timeZone: await this.userTimeZone(ctx.userId),
      args,
    });
  }

  private async runMonthlySummary(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    const { month } = monthlySummaryInput.parse(args);
    const timeZone = await this.userTimeZone(ctx.userId);
    const window = monthWindow({ month, timeZone });
    const summary = await this.analytics.getAnalyticsSummary(
      ctx.userId,
      window.from,
      window.to,
    );
    return {
      month,
      baseCurrency: summary.baseCurrency,
      income: summary.totals.income,
      expenses: summary.totals.expenses,
      cashFlow: summary.cashFlow,
    };
  }

  private async runBudgetOverview(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    return executeBudgetOverview({
      facade: this.facade,
      userId: ctx.userId,
      timeZone: await this.userTimeZone(ctx.userId),
      now: new Date(),
      args,
    });
  }

  private runBudgetUpdateLimit(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    return executeBudgetUpdateLimit({
      facade: this.facade,
      userId: ctx.userId,
      args,
    });
  }
}
