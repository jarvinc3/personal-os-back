import type { FactoryProvider } from '@nestjs/common';
import {
  AI_CAPABILITY_PROVIDERS,
  type AiCapabilityProvider,
} from '@personal-os/contracts';
import {
  FinanceAiCapabilities,
  FinanceEmailProductAiCapabilities,
  FinanceSettingsAiCapabilities,
} from '@personal-os/finance';
import {
  AiEmailAiCapabilities,
  AiEvidenceAiCapabilities,
  AiKnowledgeAiCapabilities,
  AiMemoriesAiCapabilities,
  AiSignalsAiCapabilities,
} from '@personal-os/intelligence';
import { NotificationsAiCapabilities } from '@personal-os/notifications';
import { UsersAiCapabilities } from '@personal-os/users';

export const AI_CAPABILITY_PROVIDERS_DEFINITION: FactoryProvider<
  readonly AiCapabilityProvider[]
> = {
  provide: AI_CAPABILITY_PROVIDERS,
  useFactory: (
    finance: FinanceAiCapabilities,
    financeEmailProduct: FinanceEmailProductAiCapabilities,
    financeSettings: FinanceSettingsAiCapabilities,
    account: UsersAiCapabilities,
    notifications: NotificationsAiCapabilities,
    knowledge: AiKnowledgeAiCapabilities,
    email: AiEmailAiCapabilities,
    evidence: AiEvidenceAiCapabilities,
    memories: AiMemoriesAiCapabilities,
    signals: AiSignalsAiCapabilities,
  ): readonly AiCapabilityProvider[] => [
    finance,
    financeEmailProduct,
    financeSettings,
    account,
    notifications,
    knowledge,
    email,
    evidence,
    memories,
    signals,
  ],
  inject: [
    FinanceAiCapabilities,
    FinanceEmailProductAiCapabilities,
    FinanceSettingsAiCapabilities,
    UsersAiCapabilities,
    NotificationsAiCapabilities,
    AiKnowledgeAiCapabilities,
    AiEmailAiCapabilities,
    AiEvidenceAiCapabilities,
    AiMemoriesAiCapabilities,
    AiSignalsAiCapabilities,
  ],
};
