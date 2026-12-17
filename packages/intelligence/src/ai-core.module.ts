import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@personal-os/config';
import {
  AI_CONVERSATION_INFERENCE,
  AI_CAPABILITY_REGISTRY,
  EMAIL_PRODUCT_PROPOSAL_DRAFT_SOURCE,
  INFERENCE_COMPLETION,
} from '@personal-os/contracts';
import { AiInferenceGateway } from './inference/application/ai-inference.gateway';
import { AiChatInferenceService } from './inference/application/ai-chat-inference.service';
import { InferenceCompletionAdapter } from './inference/application/inference-completion.adapter';
import { AiService } from './inference/application/ai.service';
import { AiInferenceDataService } from './inference/infrastructure/ai-inference-data.service';
import { AiInferenceRetentionScheduler } from './inference/infrastructure/ai-inference-retention.scheduler';
import { AiProviderRateLimiter } from './inference/infrastructure/ai-provider-rate-limiter';
import { createAiProviderPool } from './inference/ai-provider-pool';
import {
  AI_TASK_MODELS,
  configAiTaskModels,
  type AiTaskModels,
} from './inference/ai-models';
import { AI_PROVIDER } from './shared/ai-provider.token';
import { AiRolesController } from './roles/ai-roles.controller';
import { AiRolesService } from './roles/ai-roles.service';
import { RolesGuard } from './roles/roles.guard';
import { AiConsentController } from './consent/ai-consent.controller';
import { AiConsentService } from './consent/ai-consent.service';
import { AiIntelligenceController } from './email/ai-intelligence.controller';
import { EmailUsageController } from './email/email-usage.controller';
import { EmailUsageService } from './email/email-usage.service';
import { AiCostReportController } from './inference/presentation/ai-cost-report.controller';
import { AiCostReportService } from './inference/application/ai-cost-report.service';
import { AiEmailSourceService } from './email/ai-email-source.service';
import { AiEmailRetentionScheduler } from './email/ai-email-retention.scheduler';
import { GmailSyncService } from './email/gmail-sync.service';
import { AiEvidenceController } from './evidence/ai-evidence.controller';
import { AiEvidenceService } from './evidence/ai-evidence.service';
import { AiKnowledgeService } from './knowledge/ai-knowledge.service';
import { AiDataDeletionService } from './knowledge/ai-data-deletion.service';
import { AiEmailAiCapabilities } from './email/ai-email-ai-capabilities';
import { EmailProductProposalDraftSource } from './email/email-product-proposal-draft-source';
import { AiKnowledgeAiCapabilities } from './knowledge/ai-knowledge-ai-capabilities';
import { AiEvidenceAiCapabilities } from './evidence/ai-evidence-ai-capabilities';
import { AiMemoriesAiCapabilities } from './memories/ai-memories-ai-capabilities';
import { AiSignalsAiCapabilities } from './signals/ai-signals-ai-capabilities';
import { AiKnowledgeController } from './knowledge/ai-knowledge.controller';
import { AiEmailClassificationService } from './email/ai-email-classification.service';
import { AiEmailReclassificationService } from './email/email-reclassification.service';
import { EmailSampleImportService } from './email/email-sample-import.service';
import { EmailSampleImportJobsRepository } from './email/email-sample-import-jobs.repository';
import { EmailSampleImportProcessor } from './email/email-sample-import.processor';
import { EmailProductProposalsService } from './email/email-product-proposals.service';
import { EmailProductProposalsController } from './email/email-product-proposals.controller';
import { EmailProductProposalCatalogRegistry } from './email/email-product-proposal-catalog.registry';
import { BullModule } from '@nestjs/bullmq';
import { isBullMqEnabledFromProcessEnv } from '@personal-os/config';
import { QueueNames } from '@personal-os/core';
import { AiSignalsController } from './signals/ai-signals.controller';
import { AiSignalsService } from './signals/ai-signals.service';
import { AiSignalOutboxBridge } from './signals/ai-signal-outbox.bridge';
import { AiSignalReplayController } from './signals/ai-signal-replay.controller';
import { AiSignalReplaySelector } from './signals/ai-signal-replay.selector';
import { AiSignalReplayService } from './signals/ai-signal-replay.service';
import { AiSignalRouter } from './signals/ai-signal-router';
import { AiSignalStuckAlertScheduler } from './signals/ai-signal-stuck-alert.scheduler';
import { AiCapabilityRegistry } from './capabilities/ai-capability.registry';
import { AiConversationController } from './conversations/presentation/ai-conversation.controller';
import { AiConversationStore } from './conversations/application/ai-conversation.store';
import { AiBudgetService } from './conversations/application/ai-budget.service';
import { AiOrchestrator } from './conversations/application/ai.orchestrator';
import { AiInferenceAdapter } from './conversations/infrastructure/ai-inference.adapter';
import { AiConversationDataService } from './conversations/application/ai-conversation-data.service';
import { AiContextAssembler } from './conversations/application/ai-context-assembler';
import { AiActionsController } from './actions/presentation/ai-actions.controller';
import { AiMemoriesController } from './memories/ai-memories.controller';
import { AiActionsRepository } from './actions/infrastructure/ai-actions.repository';
import { AiActionsReaperService } from './actions/infrastructure/ai-actions-reaper.service';
import { AiActionsRetentionScheduler } from './actions/infrastructure/ai-actions-retention.scheduler';
import { AiActionSourceRepository } from './actions/infrastructure/ai-action-source.repository';
import { AiActionSourceService } from './actions/application/ai-action-source.service';
import { AiActionPolicyService } from './actions/application/ai-action-policy.service';
import { AiActionsService } from './actions/application/ai-actions.service';
import { AiMemoriesService } from './memories/ai-memories.service';
import { AiSignalConsumerRegistry } from './signals/ai-signal-consumer.registry';
import { AiSignalRoutingProcessor } from './signals/ai-signal-routing.processor';
import { ViewSuggestionsController } from './suggestions/presentation/view-suggestions.controller';
import { ViewSuggestionsService } from './suggestions/application/view-suggestions.service';
import { ViewSuggestionDataService } from './suggestions/application/view-suggestion-data.service';
import { ViewSuggestionGenerator } from './suggestions/application/view-suggestion.generator';
import { ViewSuggestionBudgetService } from './suggestions/application/view-suggestion-budget.service';
import { BudgetViewSuggestionPlanner } from './suggestions/application/budget-view-suggestion.planner';
import { ViewSuggestionStore } from './suggestions/infrastructure/view-suggestion.store';
import { AiProactiveService } from './proactive/ai-proactive.service';
import { ProactiveSuggestionStore } from './proactive/proactive.store';
import { ProactiveSuggestionGenerator } from './proactive/proactive-suggestion.generator';
import { ProactiveSuggestionsController } from './proactive/proactive-suggestions.controller';

const bullMqEnabled = isBullMqEnabledFromProcessEnv();

/**
 * Provider kernel with no Finance/Notifications imports.
 * Global so Finance injects the neutral inference port without importing AI.
 */
@Global()
@Module({
  imports: [
    ...(bullMqEnabled
      ? [
          BullModule.registerQueue({ name: QueueNames.AI_SIGNAL_ROUTING }),
          BullModule.registerQueue({
            name: QueueNames.AI_EMAIL_SAMPLE_IMPORT,
          }),
        ]
      : []),
  ],
  controllers: [
    AiRolesController,
    AiConsentController,
    AiIntelligenceController,
    EmailUsageController,
    AiCostReportController,
    EmailProductProposalsController,
    AiEvidenceController,
    AiKnowledgeController,
    AiSignalsController,
    AiSignalReplayController,
    AiConversationController,
    AiActionsController,
    AiMemoriesController,
    ViewSuggestionsController,
    ProactiveSuggestionsController,
  ],
  providers: [
    { provide: APP_GUARD, useClass: RolesGuard },
    RolesGuard,
    AiRolesService,
    AiConsentService,
    AiEmailSourceService,
    AiEmailRetentionScheduler,
    AiEmailClassificationService,
    EmailUsageService,
    AiCostReportService,
    AiEmailReclassificationService,
    EmailSampleImportService,
    EmailSampleImportJobsRepository,
    ...(bullMqEnabled ? [EmailSampleImportProcessor] : []),
    EmailProductProposalsService,
    EmailProductProposalCatalogRegistry,
    AiSignalsService,
    AiSignalOutboxBridge,
    AiSignalConsumerRegistry,
    AiSignalRouter,
    AiSignalReplaySelector,
    AiSignalReplayService,
    AiSignalStuckAlertScheduler,
    ...(bullMqEnabled ? [AiSignalRoutingProcessor] : []),
    AiCapabilityRegistry,
    AiActionsRepository,
    AiActionSourceRepository,
    AiActionSourceService,
    AiActionPolicyService,
    AiActionsService,
    AiMemoriesService,
    AiActionsReaperService,
    AiActionsRetentionScheduler,
    { provide: AI_CAPABILITY_REGISTRY, useExisting: AiCapabilityRegistry },
    AiConversationStore,
    AiContextAssembler,
    AiBudgetService,
    AiOrchestrator,
    AiInferenceAdapter,
    { provide: AI_CONVERSATION_INFERENCE, useExisting: AiInferenceAdapter },
    AiConversationDataService,
    ViewSuggestionStore,
    ViewSuggestionBudgetService,
    ProactiveSuggestionStore,
    ProactiveSuggestionGenerator,
    AiProactiveService,
    ViewSuggestionGenerator,
    BudgetViewSuggestionPlanner,
    ViewSuggestionsService,
    ViewSuggestionDataService,
    GmailSyncService,
    AiEvidenceService,
    AiKnowledgeService,
    AiDataDeletionService,
    AiKnowledgeAiCapabilities,
    AiEmailAiCapabilities,
    EmailProductProposalDraftSource,
    {
      provide: EMAIL_PRODUCT_PROPOSAL_DRAFT_SOURCE,
      useExisting: EmailProductProposalDraftSource,
    },
    AiEvidenceAiCapabilities,
    AiMemoriesAiCapabilities,
    AiSignalsAiCapabilities,
    {
      provide: AI_TASK_MODELS,
      useFactory: (config: ConfigService<Env, true>) =>
        configAiTaskModels(config),
      inject: [ConfigService],
    },
    {
      provide: AI_PROVIDER,
      useFactory: (config: ConfigService<Env, true>, models: AiTaskModels) =>
        createAiProviderPool({
          groqApiKey: config.get('GROQ_API_KEY', { infer: true }),
          openRouterApiKey: config.get('OPENROUTER_API_KEY', { infer: true }),
          models,
        }),
      inject: [ConfigService, AI_TASK_MODELS],
    },
    AiService,
    AiProviderRateLimiter,
    AiInferenceGateway,
    AiChatInferenceService,
    InferenceCompletionAdapter,
    AiInferenceDataService,
    AiInferenceRetentionScheduler,
    {
      provide: INFERENCE_COMPLETION,
      useExisting: InferenceCompletionAdapter,
    },
  ],
  exports: [
    AiKnowledgeAiCapabilities,
    AiEmailAiCapabilities,
    EmailProductProposalDraftSource,
    EMAIL_PRODUCT_PROPOSAL_DRAFT_SOURCE,
    AiEvidenceAiCapabilities,
    AiMemoriesAiCapabilities,
    AiSignalsAiCapabilities,
    AiCapabilityRegistry,
    AiActionsService,
    AiMemoriesService,
    AiActionsRepository,
    AI_CAPABILITY_REGISTRY,
    AI_CONVERSATION_INFERENCE,
    AiConversationDataService,
    AiConversationStore,
    AiSignalsService,
    AiSignalReplayService,
    ViewSuggestionsService,
    ViewSuggestionDataService,
    ViewSuggestionStore,
    AiProactiveService,
    AiSignalConsumerRegistry,
    AiRolesService,
    AiConsentService,
    AiEmailSourceService,
    EmailProductProposalCatalogRegistry,
    AiService,
    AiProviderRateLimiter,
    AiInferenceGateway,
    AiInferenceDataService,
    INFERENCE_COMPLETION,
  ],
})
export class AiCoreModule {}
