import { DEFAULT_AI_MODEL } from '@personal-os/config';
import { AI_TASK } from './ai-tasks';
import { modelForTask, readAiTaskModels, type AiTaskModels } from './ai-models';

const models = readAiTaskModels(() => undefined);

function modelsWith(overrides: {
  groq?: Partial<Record<string, string>>;
  openRouter?: Partial<Record<string, string>>;
}): AiTaskModels {
  return {
    groq: { ...models.groq, ...overrides.groq },
    openRouter: { ...models.openRouter, ...overrides.openRouter },
    default: models.default,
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

  it('uses the documented default for a blank value', () => {
    const blank = readAiTaskModels((key) =>
      key === 'AI_MODEL_OPENROUTER_DEFAULT' ? '   ' : undefined,
    );

    expect(blank.default.openRouter).toBe(DEFAULT_AI_MODEL.openRouter);
  });

  it('keeps the default pair independent from the task models', () => {
    const configured = readAiTaskModels((key) =>
      key === 'AI_MODEL_GROQ_DEFAULT' ? 'otro/proveedor' : 'x/modelo',
    );

    expect(configured.default.groq).toBe('otro/proveedor');
    expect(configured.groq[AI_TASK.CHAT]).toBe('x/modelo');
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
