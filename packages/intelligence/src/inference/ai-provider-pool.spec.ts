import { createAiProviderPool } from './ai-provider-pool';
import { readAiTaskModels } from './ai-models';

const models = readAiTaskModels(() => undefined);

describe('createAiProviderPool', () => {
  it('builds only the providers with a configured key', () => {
    const pool = createAiProviderPool({
      groqApiKey: 'groq-test-key',
      openRouterApiKey: 'openrouter-test-key',
      models,
    });

    expect(pool.map((provider) => provider.name)).toEqual([
      'Groq',
      'OpenRouter',
    ]);
  });

  it('skips a provider when its key is empty', () => {
    const pool = createAiProviderPool({
      groqApiKey: '',
      openRouterApiKey: 'openrouter-test-key',
      models,
    });

    expect(pool.map((provider) => provider.name)).toEqual(['OpenRouter']);
  });

  it('returns an empty pool when no key is configured', () => {
    expect(createAiProviderPool({ models })).toEqual([]);
  });
});
