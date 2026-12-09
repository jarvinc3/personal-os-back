import { createGroqProvider } from '../providers/groq.provider';
import { createOpenRouterProvider } from '../providers/openrouter.provider';
import type { AIService } from '../shared/ai.types';
import type { AiTaskModels } from './ai-models';

export type AiProviderKeys = {
  groqApiKey?: string;
  openRouterApiKey?: string;
  models: AiTaskModels;
};

/**
 * Builds the provider pool from the configured keys. A missing key disables
 * that provider instead of failing the boot. Each provider resolves the model
 * from the task, so the round robin keeps choosing the provider.
 */
export function createAiProviderPool({
  groqApiKey,
  openRouterApiKey,
  models,
}: AiProviderKeys): AIService[] {
  const providers: AIService[] = [];

  if (groqApiKey) {
    providers.push(createGroqProvider({ apiKey: groqApiKey, models }));
  }
  if (openRouterApiKey) {
    providers.push(
      createOpenRouterProvider({ apiKey: openRouterApiKey, models }),
    );
  }

  return providers;
}
