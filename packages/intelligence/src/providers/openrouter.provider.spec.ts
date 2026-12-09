jest.mock('@openrouter/sdk', () => {
  const send = jest.fn();
  function OpenRouter() {
    return { chat: { send } };
  }
  return { OpenRouter, __send: send };
});

import { readAiTaskModels } from '../inference/ai-models';
import { AI_TASK } from '../inference/ai-tasks';
import { createOpenRouterProvider } from './openrouter.provider';

const sdk = jest.requireMock<{ __send: jest.Mock }>('@openrouter/sdk');

const models = readAiTaskModels((key) =>
  key === 'AI_MODEL_OPENROUTER_CHAT' ? 'meta-llama/llama-4-scout' : undefined,
);

describe('OpenRouter provider', () => {
  beforeEach(() => {
    sdk.__send.mockReset();
  });

  it('bounds the output budget so a low balance can pay for the call', async () => {
    sdk.__send.mockResolvedValue({
      choices: [
        {
          message: {
            content: 'Hola',
            toolCalls: [
              {
                id: 'call-1',
                function: { name: 'buscar', arguments: '{"q":1}' },
              },
            ],
          },
        },
      ],
      usage: { promptTokens: 9, completionTokens: 2 },
    });
    const provider = createOpenRouterProvider({ apiKey: 'test-key', models });

    const completion = await provider.chatComplete!({
      messages: [{ role: 'user', content: 'Hola' }],
    });

    expect(sdk.__send).toHaveBeenCalledWith({
      chatRequest: expect.objectContaining({
        model: 'deepseek/deepseek-v4-flash',
        maxTokens: 4096,
        stream: false,
      }),
    });
    expect(completion).toEqual({
      content: 'Hola',
      toolCalls: [{ id: 'call-1', name: 'buscar', arguments: { q: 1 } }],
      usage: { inputTokens: 9, outputTokens: 2 },
    });
  });

  it('sends the model configured for the task being run', async () => {
    sdk.__send.mockResolvedValue({ choices: [{ message: { content: '' } }] });
    const provider = createOpenRouterProvider({ apiKey: 'test-key', models });

    await provider.chatComplete!({
      messages: [{ role: 'user', content: 'Hola' }],
      task: AI_TASK.CHAT,
    });

    expect(sdk.__send).toHaveBeenCalledWith({
      chatRequest: expect.objectContaining({
        model: 'meta-llama/llama-4-scout',
      }),
    });
    expect(provider.modelForTask(AI_TASK.CHAT)).toBe(
      'meta-llama/llama-4-scout',
    );
    expect(provider.modelForTask(AI_TASK.VIEW_SUGGESTIONS)).toBe(
      'deepseek/deepseek-v4-flash',
    );
  });

  it('streams content and joins tool call chunks', async () => {
    function* chunks() {
      yield { choices: [{ delta: { content: 'Hola' } }] };
      yield { choices: [{ delta: { content: '!' } }] };
      yield {
        choices: [
          {
            delta: {
              toolCalls: [
                {
                  index: 0,
                  id: 'call-1',
                  function: { name: 'buscar', arguments: '{"q":' },
                },
              ],
            },
          },
        ],
      };
      yield {
        choices: [
          {
            delta: {
              toolCalls: [{ index: 0, function: { arguments: '"uno"}' } }],
            },
          },
        ],
      };
      yield {
        choices: [],
        usage: { promptTokens: 9, completionTokens: 2 },
      };
    }
    sdk.__send.mockResolvedValue(chunks());
    const provider = createOpenRouterProvider({ apiKey: 'test-key', models });
    const onContent = jest.fn();

    await expect(
      provider.chatStream!({
        messages: [{ role: 'user', content: 'Hola' }],
        onContent,
      }),
    ).resolves.toEqual({
      content: 'Hola!',
      toolCalls: [{ id: 'call-1', name: 'buscar', arguments: { q: 'uno' } }],
      usage: { inputTokens: 9, outputTokens: 2 },
    });
    expect(onContent.mock.calls).toEqual([['Hola'], ['!']]);
    expect(sdk.__send).toHaveBeenCalledWith(
      {
        chatRequest: expect.objectContaining({
          model: 'deepseek/deepseek-v4-flash',
          maxTokens: 4096,
          stream: true,
        }),
      },
      expect.any(Object),
    );
  });
});
