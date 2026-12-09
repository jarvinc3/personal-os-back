import type { AiCapabilityRegistryPort } from '@personal-os/contracts';
import { ProactiveSuggestionGenerator } from './proactive-suggestion.generator';
import {
  UNTRUSTED_EMAIL_CLOSE,
  UNTRUSTED_EMAIL_OPEN,
  UNTRUSTED_EMAIL_RULE,
} from '../shared/untrusted-email';

function setup() {
  const inference = {
    infer: jest.fn().mockResolvedValue({
      provider: 'test',
      model: 'qwen/qwen3.8-27b',
      value: {
        title: 'Tenés un movimiento por revisar',
        body: 'Quedó esperando una decisión.',
        action: null,
      },
      inputTokens: 100,
      outputTokens: 50,
      costUsd: null,
    }),
  };
  const capabilities = {
    discover: jest.fn().mockReturnValue([]),
  };
  const generator = new ProactiveSuggestionGenerator(
    inference as never,
    capabilities as unknown as AiCapabilityRegistryPort,
  );
  return { generator, inference };
}

function requestOf(inference: { infer: jest.Mock }) {
  const [request] = inference.infer.mock.calls[0] as [
    { messages: Array<{ role: string; content: string }> },
  ];
  return request.messages;
}

describe('ProactiveSuggestionGenerator', () => {
  it('delimita el evento cuando la señal nació de un correo', async () => {
    const { generator, inference } = setup();

    await generator.generate({
      userId: 'user-1',
      signalId: 'signal-1',
      signalType: 'FINANCE.TRANSACTION_DETECTED',
      reviewReason: 'NO_LEDGER_TARGET',
    });

    const [system, user] = requestOf(inference);
    expect(system.content).toContain(UNTRUSTED_EMAIL_RULE);
    expect(
      user.content.startsWith(`Evento (JSON):\n${UNTRUSTED_EMAIL_OPEN}`),
    ).toBe(true);
    expect(user.content.endsWith(UNTRUSTED_EMAIL_CLOSE)).toBe(true);
    expect(user.content.indexOf(UNTRUSTED_EMAIL_OPEN)).toBeLessThan(
      user.content.indexOf('NO_LEDGER_TARGET'),
    );
    expect(user.content.indexOf('NO_LEDGER_TARGET')).toBeLessThan(
      user.content.indexOf(UNTRUSTED_EMAIL_CLOSE),
    );
  });

  it('deja el evento sin delimitar cuando la señal no vino de un correo', async () => {
    const { generator, inference } = setup();

    await generator.generate({
      userId: 'user-1',
      signalId: 'signal-1',
      signalType: 'AGENDA.EVENT_SOON',
      reviewReason: 'NO_LEDGER_TARGET',
    });

    const [, user] = requestOf(inference);
    expect(user.content).toBe(
      'Evento (JSON):\n{"signalType":"AGENDA.EVENT_SOON","reviewReason":"NO_LEDGER_TARGET"}',
    );
    expect(user.content).not.toContain(UNTRUSTED_EMAIL_OPEN);
  });
});
