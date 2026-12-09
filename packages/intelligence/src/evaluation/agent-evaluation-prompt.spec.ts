import { createEvaluationPromptBuilder } from './agent-evaluation-prompt';
import {
  EVALUATION_MODULE_CONTEXT,
  EVALUATION_TONE,
  EVALUATION_USER_DEFAULTS,
} from './agent-evaluation-scenario';
import type { AiCapabilityDescriptor } from '@personal-os/contracts';

const DESCRIPTORS: readonly AiCapabilityDescriptor[] = [
  {
    id: 'finance_monthly_summary',
    moduleSlug: 'finance',
    version: 1,
    description: 'Resumen del mes',
    inputSchema: { type: 'object' },
    outputSchema: { type: 'object' },
    effect: 'READ',
    undoable: false,
  },
];

describe('createEvaluationPromptBuilder', () => {
  const buildPrompt = createEvaluationPromptBuilder({
    moduleContexts: { finance: EVALUATION_MODULE_CONTEXT },
    userDefaults: EVALUATION_USER_DEFAULTS,
    tone: EVALUATION_TONE,
  });

  it('usa el prompt del chat con el contexto del escenario', async () => {
    const messages = await buildPrompt({
      descriptors: DESCRIPTORS,
      prompt: '¿Cuánto gasté este mes?',
    });

    expect(messages[0]?.role).toBe('system');
    expect(messages[0]?.content).toContain('Eres el asistente privado');
    expect(messages[0]?.content).toContain('"currentMonth":"2026-12"');
    expect(messages[0]?.content).toContain('es-DO');
    expect(messages.at(-1)).toMatchObject({
      role: 'user',
      content: '¿Cuánto gasté este mes?',
    });
  });

  it('marca un módulo sin datos como no disponible', async () => {
    const messages = await buildPrompt({
      descriptors: [
        ...DESCRIPTORS,
        { ...DESCRIPTORS[0], id: 'otros_tool', moduleSlug: 'agenda' },
      ],
      prompt: 'Hola',
    });

    expect(messages[0]?.content).toContain('"agenda":{"available":false}');
  });
});
