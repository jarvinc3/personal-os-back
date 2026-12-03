import { AiInferenceAdapter } from './ai-inference.adapter';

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
      }),
    };
    const adapter = new AiInferenceAdapter(inference as never);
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

    await expect(adapter.complete(messages, tools)).resolves.toMatchObject({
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
    expect(inference.chatComplete).toHaveBeenCalledWith(messages, undefined, [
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
    ]);
  });

  it('traduce un fallo del proveedor a servicio no disponible', async () => {
    const providerTimeout = new Error('Request timed out');
    const inference = {
      chatStream: jest.fn().mockRejectedValue(providerTimeout),
    };
    const adapter = new AiInferenceAdapter(inference as never);

    await expect(
      adapter.stream({
        messages: [{ role: 'user', content: '¿Cuánto gasté?' }],
        onContent: jest.fn(),
      }),
    ).rejects.toMatchObject({ status: 503, cause: providerTimeout });
  });

  it('deja pasar la cancelación del cliente sin convertirla en fallo del proveedor', async () => {
    const aborted = new Error('The operation was aborted');
    const signal = AbortSignal.abort();
    const inference = {
      chatStream: jest.fn().mockRejectedValue(aborted),
    };
    const adapter = new AiInferenceAdapter(inference as never);

    await expect(
      adapter.stream({
        messages: [{ role: 'user', content: '¿Cuánto gasté?' }],
        signal,
        onContent: jest.fn(),
      }),
    ).rejects.toBe(aborted);
  });
});
