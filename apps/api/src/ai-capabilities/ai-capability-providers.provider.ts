import type { FactoryProvider } from '@nestjs/common';
import {
  AI_CAPABILITY_PROVIDERS,
  type AiCapabilityProvider,
} from '@personal-os/contracts';
import {
  FinanceAiCapabilities,
  FinanceSettingsAiCapabilities,
} from '@personal-os/finance';
import { NotificationsAiCapabilities } from '@personal-os/notifications';
import { UsersAiCapabilities } from '@personal-os/users';

export const AI_CAPABILITY_PROVIDERS_DEFINITION: FactoryProvider<
  readonly AiCapabilityProvider[]
> = {
  provide: AI_CAPABILITY_PROVIDERS,
  useFactory: (
    finance: FinanceAiCapabilities,
    financeSettings: FinanceSettingsAiCapabilities,
    account: UsersAiCapabilities,
    notifications: NotificationsAiCapabilities,
  ): readonly AiCapabilityProvider[] => [
    finance,
    financeSettings,
    account,
    notifications,
  ],
  inject: [
    FinanceAiCapabilities,
    FinanceSettingsAiCapabilities,
    UsersAiCapabilities,
    NotificationsAiCapabilities,
  ],
};
