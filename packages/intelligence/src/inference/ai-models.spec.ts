import { DEFAULT_AI_MODEL } from '@personal-os/config';
import { AI_TASK } from './ai-tasks';
import {
  modelForTask,
  otherProvider,
  primaryProviderForTask,
  providerIdFromName,
  providerOrderForTask,
  readAiTaskModels,
  type AiTaskModels,
} from './ai-models';

const models = readAiTaskModels(() => undefined);

function modelsWith(overrides: {
  groq?: Partial<Record<string, string>>;
  openRouter?: Partial<Record<string, string>>;
  primary?: Partial<Record<string, 'groq' | 'openRouter'>>;
  defaultPrimary?: 'groq' | 'openRouter';
}): AiTaskModels {
  return {
    ...models,
    groq: { ...models.groq, ...overrides.groq },
    openRouter: { ...models.openRouter, ...overrides.openRouter },
    primary: { ...models.primary, ...overrides.primary },
    defaultPrimary: overrides.defaultPrimary ?? models.defaultPrimary,
  };
}

describe('readAiTaskModels', () => {
  it('starts every task with the pair the gateway used before', () => {
    expect(models.groq[AI_TASK.CHAT]).toBe(DEFAULT_AI_MODEL.groq);
    expect(models.openRouter[AI_TASK.CHAT]).toBe(DEFAULT_AI_MODEL.openRouter);
    expect(models.groq[AI_TASK.CHAT_SUMMARY]).toBe(DEFAULT_AI_MODEL.groq);
    expect(models.openRouter[AI_TASK.VIEW_SUGGESTIONS]).toBe(
      DEFAULT_AI_MODEL.openRouter,
    );
    expect(models.groq[AI_TASK.PROACTIVE_SUGGESTION]).toBe(
      DEFAULT_AI_MODEL.groq,
    );
    expect(models.openRouter[AI_TASK.EMAIL_CLASSIFICATION]).toBe(
      DEFAULT_AI_MODEL.openRouter,
    );
    expect(models.default).toEqual({
      groq: DEFAULT_AI_MODEL.groq,
      openRouter: DEFAULT_AI_MODEL.openRouter,
    });
  });

  it('starts every task with Groq as the primary provider', () => {
    expect(models.primary[AI_TASK.CHAT]).toBe('groq');
    expect(models.primary[AI_TASK.CHAT_SUMMARY]).toBe('groq');
    expect(models.primary[AI_TASK.VIEW_SUGGESTIONS]).toBe('groq');
    expect(models.primary[AI_TASK.PROACTIVE_SUGGESTION]).toBe('groq');
    expect(models.primary[AI_TASK.EMAIL_CLASSIFICATION]).toBe('groq');
    expect(models.defaultPrimary).toBe('groq');
  });

  it('takes the configured value of each task and provider', () => {
    const configured = readAiTaskModels((key) =>
      key === 'AI_MODEL_GROQ_CHAT' ? 'meta-llama/llama-4-scout' : undefined,
    );

    expect(configured.groq[AI_TASK.CHAT]).toBe('meta-llama/llama-4-scout');
    expect(configured.groq[AI_TASK.VIEW_SUGGESTIONS]).toBe(
      DEFAULT_AI_MODEL.groq,
    );
    expect(configured.openRouter[AI_TASK.CHAT]).toBe(
      DEFAULT_AI_MODEL.openRouter,
    );
  });

  it('reads the primary provider per task and the default', () => {
    const configured = readAiTaskModels((key) => {
      if (key === 'AI_PRIMARY_PROVIDER_CHAT') {
        return 'openrouter';
      }
      if (key === 'AI_PRIMARY_PROVIDER_DEFAULT') {
        return 'OpenRouter';
      }
      return undefined;
    });

    expect(configured.primary[AI_TASK.CHAT]).toBe('openRouter');
    expect(configured.primary[AI_TASK.CHAT_SUMMARY]).toBe('groq');
    expect(configured.defaultPrimary).toBe('openRouter');
  });

  it('fails fast on an unknown primary provider', () => {
    expect(() =>
      readAiTaskModels((key) =>
        key === 'AI_PRIMARY_PROVIDER_CHAT' ? 'anthropic' : undefined,
      ),
    ).toThrow(/Unknown AI provider in AI_PRIMARY_PROVIDER_CHAT/);
  });

  it('uses the documented default for a blank value', () => {
    const blank = readAiTaskModels((key) => {
      if (key === 'AI_MODEL_OPENROUTER_DEFAULT') {
        return '   ';
      }
      if (key === 'AI_PRIMARY_PROVIDER_CHAT') {
        return '   ';
      }
      return undefined;
    });

    expect(blank.default.openRouter).toBe(DEFAULT_AI_MODEL.openRouter);
    expect(blank.primary[AI_TASK.CHAT]).toBe('groq');
  });

  it('keeps the default pair independent from the task models', () => {
    const configured = readAiTaskModels((key) => {
      if (key === 'AI_MODEL_GROQ_DEFAULT') {
        return 'otro/proveedor';
      }
      return key.startsWith('AI_MODEL_') ? 'x/modelo' : undefined;
    });

    expect(configured.default.groq).toBe('otro/proveedor');
    expect(configured.groq[AI_TASK.CHAT]).toBe('x/modelo');
  });
});

describe('provider selection', () => {
  it('returns the task primary and the other provider as fallback', () => {
    const configured = modelsWith({
      primary: { [AI_TASK.CHAT]: 'openRouter' },
    });

    expect(
      providerOrderForTask({ task: AI_TASK.CHAT, models: configured }),
    ).toEqual(['openRouter', 'groq']);
    expect(otherProvider('openRouter')).toBe('groq');
    expect(otherProvider('groq')).toBe('openRouter');
  });

  it('uses the default primary for a task without its own provider', () => {
    expect(
      primaryProviderForTask({ task: 'finance.quick-entry', models }),
    ).toBe('groq');
  });

  it('moves the preferred provider to the front of the pair', () => {
    expect(
      providerOrderForTask({
        task: AI_TASK.CHAT,
        models,
        preferredProvider: 'OpenRouter',
      }),
    ).toEqual(['openRouter', 'groq']);
  });

  it('ignores a preferred provider without a configured key', () => {
    expect(
      providerOrderForTask({
        task: AI_TASK.CHAT,
        models,
        preferredProvider: 'OpenRouter',
        availableProviders: new Set(['groq']),
      }),
    ).toEqual(['groq', 'openRouter']);
  });

  it('ignores an unknown preferred provider', () => {
    expect(
      providerOrderForTask({
        task: AI_TASK.CHAT,
        models,
        preferredProvider: 'anthropic',
      }),
    ).toEqual(['groq', 'openRouter']);
  });

  it('maps the provider names used by the clients', () => {
    expect(providerIdFromName('Groq')).toBe('groq');
    expect(providerIdFromName('OpenRouter')).toBe('openRouter');
    expect(providerIdFromName('otro')).toBeNull();
  });
});

describe('modelForTask', () => {
  it('returns the task model of the chosen provider', () => {
    const configured = modelsWith({
      groq: { [AI_TASK.CHAT]: 'meta-llama/llama-4' },
      openRouter: { [AI_TASK.CHAT]: 'otro/modelo-openrouter' },
    });

    expect(
      modelForTask({
        provider: 'groq',
        task: AI_TASK.CHAT,
        models: configured,
      }),
    ).toBe('meta-llama/llama-4');
    expect(
      modelForTask({
        provider: 'openRouter',
        task: AI_TASK.CHAT,
        models: configured,
      }),
    ).toBe('otro/modelo-openrouter');
  });

  it('falls back to the default pair for a task without its own model', () => {
    expect(
      modelForTask({
        provider: 'groq',
        task: 'finance.quick-entry',
        models,
      }),
    ).toBe(DEFAULT_AI_MODEL.groq);
  });

  it('falls back to the default pair when the call has no task', () => {
    expect(modelForTask({ provider: 'openRouter', models })).toBe(
      DEFAULT_AI_MODEL.openRouter,
    );
  });
});
