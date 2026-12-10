import { HttpException, HttpStatus } from '@nestjs/common';
import type { AiConversationInferenceContext } from '@personal-os/contracts';
import { AiInferenceAdapter } from './ai-inference.adapter';
import { AI_CHAT_INFERENCE_ERROR } from '../../inference/application/ai-chat-inference.service';

const turnContext: AiConversationInferenceContext = {
  userId: 'user-1',
  conversationId: 'conversation-1',
  turnKey: 'turn-1',
  callKey: '0',
  task: 'AI_CHAT',
};

function setup(inference: Record<string, jest.Mock>) {
  const chatInference = {
    assertCanSpend: jest.fn().mockResolvedValue(undefined),
    recordSuccess: jest.fn().mockResolvedValue(undefined),
    recordFailure: jest.fn().mockResolvedValue(undefined),
  };
  return {
    adapter: new AiInferenceAdapter(inference as never, chatInference as never),
    chatInference,
  };
}

function recordedLatencyMs(recordMock: jest.Mock): number {
  const input = recordMock.mock.calls[0][0] as { latencyMs: number };
  return input.latencyMs;
}

describe('AiInferenceAdapter', () => {
  it('uses the existing provider gateway and maps registered capabilities to tools', async () => {
    const inference = {
      chatComplete: jest.fn().mockResolvedValue({
        content: '',
        toolCalls: [
          {
            id: 'call-1',
            name: 'finance_monthly_summary',
            arguments: { month: '2026-11' },
          },
        ],
        provider: 'Groq',
        model: 'model-1',
        usage: { inputTokens: 12, outputTokens: 4 },
      }),
    };
    const { adapter, chatInference } = setup(inference);
    const messages = [{ role: 'user' as const, content: 'Gastos del mes' }];
    const tools = [
      {
        name: 'finance_monthly_summary',
        description: 'Monthly spending',
        parameters: { type: 'object' },
        moduleSlug: 'finance',
        effect: 'READ' as const,
      },
      {
        name: 'finance.update_budget',
        description: 'Update budget',
        parameters: { type: 'object' },
        moduleSlug: 'finance',
        effect: 'WRITE' as const,
        actionPolicy: 'CONFIRM_REQUIRED' as const,
      },
    ];

    await expect(adapter.complete({ messages, tools })).resolves.toMatchObject({
      content: '',
      provider: 'Groq',
      toolCalls: [
        {
          id: 'call-1',
          name: 'finance_monthly_summary',
          arguments: { month: '2026-11' },
        },
      ],
    });
    expect(inference.chatComplete).toHaveBeenCalledWith({
      messages,
      task: undefined,
      preferredProvider: undefined,
      tools: [
        {
          name: 'finance_monthly_summary',
          description: 'Monthly spending',
          parameters: { type: 'object' },
          mutating: false,
          targetModule: 'finance',
        },
        {
          name: 'finance.update_budget',
          description: 'Update budget',
          parameters: { type: 'object' },
          mutating: true,
          targetModule: 'finance',
        },
      ],
    });
    expect(chatInference.assertCanSpend).toHaveBeenCalled();
  });

  it('mide la llamada con su turno, proveedor, modelo y uso', async () => {
    const inference = {
      chatComplete: jest.fn().mockResolvedValue({
        content: 'Listo',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
        usage: { inputTokens: 12, outputTokens: 4 },
        fallbackCount: 0,
      }),
    };
    const { adapter, chatInference } = setup(inference);

    await adapter.complete({
      messages: [{ role: 'user', content: '¿Cuánto gasté?' }],
      inference: turnContext,
    });

    expect(inference.chatComplete).toHaveBeenCalledWith(
      expect.objectContaining({ task: 'AI_CHAT' }),
    );
    expect(chatInference.recordSuccess).toHaveBeenCalledWith({
      context: turnContext,
      provider: 'Groq',
      model: 'model-1',
      usage: { inputTokens: 12, outputTokens: 4 },
      fallbackCount: 0,
      latencyMs: recordedLatencyMs(chatInference.recordSuccess),
    });
  });

  it('no llama al modelo cuando el freno diario ya está agotado', async () => {
    const inference = { chatComplete: jest.fn() };
    const { adapter, chatInference } = setup(inference);
    const budgetError = new HttpException(
      { code: 'AI_DAILY_COST_LIMIT_REACHED' },
      HttpStatus.TOO_MANY_REQUESTS,
    );
    chatInference.assertCanSpend.mockRejectedValueOnce(budgetError);

    await expect(
      adapter.complete({
        messages: [{ role: 'user', content: '¿Cuánto gasté?' }],
        inference: turnContext,
      }),
    ).rejects.toBe(budgetError);
    expect(inference.chatComplete).not.toHaveBeenCalled();
    expect(chatInference.recordFailure).not.toHaveBeenCalled();
  });

  it('traduce un fallo del proveedor a servicio no disponible y deja el intento', async () => {
    const providerTimeout = new Error('Request timed out');
    const inference = {
      chatStream: jest.fn().mockRejectedValue(providerTimeout),
    };
    const { adapter, chatInference } = setup(inference);

    await expect(
      adapter.stream({
        messages: [{ role: 'user', content: '¿Cuánto gasté?' }],
        inference: turnContext,
        onContent: jest.fn(),
      }),
    ).rejects.toMatchObject({ status: 503, cause: providerTimeout });
    expect(chatInference.recordFailure).toHaveBeenCalledWith({
      context: turnContext,
      errorCode: AI_CHAT_INFERENCE_ERROR.PROVIDER_FAILURE,
      latencyMs: recordedLatencyMs(chatInference.recordFailure),
    });
  });

  it('deja pasar la cancelación del cliente sin convertirla en fallo del proveedor', async () => {
    const aborted = new Error('The operation was aborted');
    const signal = AbortSignal.abort();
    const inference = {
      chatStream: jest.fn().mockRejectedValue(aborted),
    };
    const { adapter, chatInference } = setup(inference);

    await expect(
      adapter.stream({
        messages: [{ role: 'user', content: '¿Cuánto gasté?' }],
        signal,
        onContent: jest.fn(),
      }),
    ).rejects.toBe(aborted);
    expect(chatInference.recordFailure).toHaveBeenCalledWith({
      context: undefined,
      errorCode: AI_CHAT_INFERENCE_ERROR.CLIENT_ABORTED,
      latencyMs: recordedLatencyMs(chatInference.recordFailure),
    });
  });
});
