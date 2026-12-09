import type { AiToolCall } from '@personal-os/contracts';
import {
  redactedToolCalls,
  toolCallsByAssistantMessage,
  toolResultsByCallId,
} from './ai-conversation-tools';

function toolCall(overrides: Partial<AiToolCall> = {}): AiToolCall {
  return {
    id: 'call-1',
    name: 'finance_budget_overview',
    arguments: { month: '2026-12' },
    ...overrides,
  };
}

describe('toolResultsByCallId', () => {
  it('lee el resultado guardado de cada llamada', () => {
    const results = toolResultsByCallId([
      { role: 'assistant', content: '' },
      {
        role: 'tool',
        content: JSON.stringify({ ok: true, data: { total: '1.00' } }),
        toolCallId: 'call-1',
      },
      {
        role: 'tool',
        content: JSON.stringify({
          ok: false,
          action: { id: 'action-1' },
        }),
        toolCallId: 'call-2',
      },
    ]);

    expect(results.get('call-1')).toEqual({ ok: true });
    expect(results.get('call-2')).toEqual({ ok: false, actionId: 'action-1' });
  });

  it('un contenido ilegible cuenta como llamada fallida', () => {
    const results = toolResultsByCallId([
      { role: 'tool', content: 'no es json', toolCallId: 'call-1' },
      { role: 'assistant', content: 'sin resultado', toolCallId: 'call-2' },
    ]);

    expect(results.get('call-1')).toEqual({ ok: false });
    expect(results.has('call-2')).toBe(false);
  });
});

describe('redactedToolCalls', () => {
  it('publica etiqueta, efecto y resultado sin argumentos ni datos', () => {
    const calls = redactedToolCalls({
      calls: [toolCall()],
      results: new Map([['call-1', { ok: true }]]),
    });

    expect(calls).toEqual([
      {
        callId: 'call-1',
        capabilityId: 'finance_budget_overview',
        effect: 'READ',
        label: 'Consulté los presupuestos de diciembre',
        ok: true,
      },
    ]);
  });

  it('una llamada fallida conserva el mensaje en español', () => {
    const calls = redactedToolCalls({
      calls: [toolCall({ id: 'call-2', name: 'finance_monthly_summary' })],
      results: new Map([['call-2', { ok: false }]]),
    });

    expect(calls[0]).toMatchObject({
      label: 'No pude leer el resumen de diciembre',
      ok: false,
    });
  });

  it('incluye la acción propuesta y su etiqueta de escritura', () => {
    const calls = redactedToolCalls({
      calls: [
        toolCall({
          id: 'call-3',
          name: 'finance_budget_update_limit',
          arguments: { categoryName: 'Alimentación' },
        }),
      ],
      results: new Map([['call-3', { ok: true, actionId: 'action-1' }]]),
    });

    expect(calls[0]).toEqual({
      callId: 'call-3',
      capabilityId: 'finance_budget_update_limit',
      effect: 'WRITE',
      label: 'Dejé el tope de Alimentación para confirmar',
      ok: true,
      actionId: 'action-1',
    });
  });

  it('una llamada sin resultado guardado se lee como fallida', () => {
    const calls = redactedToolCalls({
      calls: [toolCall({ id: 'call-4', name: 'unknown_tool' })],
      results: new Map(),
    });

    expect(calls[0]).toMatchObject({
      effect: 'READ',
      ok: false,
      label: 'No pude completar esa consulta',
    });
  });
});

describe('toolCallsByAssistantMessage', () => {
  it('pega las llamadas del turno a la respuesta visible del asistente', () => {
    const groups = toolCallsByAssistantMessage({
      messages: [
        { role: 'user', content: '¿cómo voy?' },
        { role: 'assistant', content: '', toolCalls: [toolCall()] },
        { role: 'tool', content: '{"ok":true}', toolCallId: 'call-1' },
        { role: 'assistant', content: 'Vas bien.' },
      ],
      results: new Map([['call-1', { ok: true }]]),
    });

    expect(groups[0]).toBeNull();
    expect(groups[1]).toBeNull();
    expect(groups[2]).toBeNull();
    expect(groups[3]).toEqual([
      expect.objectContaining({ callId: 'call-1', ok: true }),
    ]);
  });

  it('un turno sin respuesta del asistente no publica llamadas', () => {
    const groups = toolCallsByAssistantMessage({
      messages: [
        { role: 'assistant', content: '', toolCalls: [toolCall()] },
        { role: 'tool', content: '{"ok":true}', toolCallId: 'call-1' },
      ],
      results: new Map([['call-1', { ok: true }]]),
    });

    expect(groups).toEqual([null, null]);
  });
});
