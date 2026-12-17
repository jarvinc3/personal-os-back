import { Module } from '@nestjs/common';
import { LogosModule } from '@personal-os/logos';
import { DomainEventsModule } from '@personal-os/core';
import { FinanceAnalyticsModule } from './analytics/analytics.module';
import { FinanceBalanceSheetModule } from './balance-sheet/balance-sheet.module';
import { FinanceCatalogModule } from './catalog/catalog.module';
import { FinanceEntitiesModule } from './entities/entities.module';
import { FinanceFacade } from './finance.facade';
import { FinanceFxModule } from './fx/fx.module';
import { FinanceIntegrityModule } from './integrity/integrity.module';
import { FinanceLedgerModule } from './ledger/ledger.module';
import { FinanceMerchantsModule } from './merchants/merchants.module';
import { FinancePlanningModule } from './planning/planning.module';
import { FinanceQuickEntryModule } from './quick-entry/quick-entry.module';
import { FinanceReceivableSharesModule } from './receivable-shares/receivable-shares.module';
import { FinanceReconciliationModule } from './reconciliation/reconciliation.module';
import { FinanceRecurringModule } from './recurring/recurring.module';
import { FinanceRecycleBinModule } from './shared/recycle-bin.module';
import { FinanceWipeModule } from './shared/wipe-finance.module';
import { FinanceStatementsModule } from './statements/statements.module';
import { FinanceSubscriptionsModule } from './subscriptions/subscriptions.module';
import { FinanceAiCapabilities } from './ai/finance-ai-capabilities';
import { FinanceEmailProductAiCapabilities } from './ai/finance-email-product-create';
import { FinanceSettingsAiCapabilities } from './ai/finance-settings-ai-capabilities';
import { FinanceEmailProductHints } from './ledger/application/email-product-hints.service';
import { FinanceEmailCategoryHints } from './ledger/application/email-category-hints.service';
import { ImportReviewResolutionService } from './signals/import-review-resolution.service';
import { FinanceSignalsModule } from './signals/signals.module';
import { ImportReviewController } from './signals/presentation/import-review.controller';
import { FinanceEmailProductProposalCatalog } from './catalog/application/email-product-proposal-catalog';
import { FinanceNotificationIntents } from './notifications/finance-notification-intents';
import { FinanceNotificationsListener } from './notifications/finance-notifications.listener';
import { FinanceUnusualExpenseListener } from './notifications/finance-unusual-expense.listener';
import { PrismaUnusualExpenseRepository } from './notifications/prisma-unusual-expense.repository';
/**
 * Finance composition root — domain capabilities and their AI read provider.
 */
@Module({
  imports: [
    FinanceFxModule,
    DomainEventsModule,
    FinanceCatalogModule,
    FinanceStatementsModule,
    FinancePlanningModule,
    FinanceBalanceSheetModule,
    FinanceEntitiesModule,
    FinanceAnalyticsModule,
    FinanceLedgerModule,
    FinanceMerchantsModule,
    FinanceRecurringModule,
    FinanceReconciliationModule,
    FinanceIntegrityModule,
    FinanceSubscriptionsModule,
    FinanceQuickEntryModule,
    FinanceReceivableSharesModule,
    FinanceRecycleBinModule,
    FinanceWipeModule,
    FinanceSignalsModule,
    LogosModule,
  ],
  controllers: [ImportReviewController],
  providers: [
    FinanceFacade,
    FinanceAiCapabilities,
    FinanceEmailProductAiCapabilities,
    FinanceSettingsAiCapabilities,
    ImportReviewResolutionService,
    FinanceEmailProductProposalCatalog,
    FinanceEmailProductHints,
    FinanceEmailCategoryHints,
    FinanceNotificationIntents,
    FinanceNotificationsListener,
    PrismaUnusualExpenseRepository,
    FinanceUnusualExpenseListener,
  ],
  exports: [
    FinanceFacade,
    FinanceAiCapabilities,
    FinanceEmailProductAiCapabilities,
    FinanceSettingsAiCapabilities,
    FinanceEmailProductProposalCatalog,
    FinanceEmailProductHints,
    FinanceEmailCategoryHints,
    FinanceNotificationIntents,
    FinanceSignalsModule,
  ],
})
export class FinanceModule {}
