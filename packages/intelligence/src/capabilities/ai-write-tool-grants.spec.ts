import type { AiConversationMessage } from '@personal-os/contracts';
import {
  grantedWriteModuleSlugs,
  REQUEST_WRITE_TOOLS_ID,
} from './ai-write-tool-grants';

function grant(moduleSlug: string): AiConversationMessage {
  return {
    role: 'tool',
    name: REQUEST_WRITE_TOOLS_ID,
    toolCallId: `grant-${moduleSlug}`,
    content: JSON.stringify({
      ok: true,
      moduleSlug,
      tools: [`${moduleSlug}_write`],
    }),
  };
}

function toolMessage(content: string): AiConversationMessage {
  return {
    role: 'tool',
    name: REQUEST_WRITE_TOOLS_ID,
    toolCallId: 'tool-call-1',
    content,
  };
}

function userTurn(content: string): AiConversationMessage {
  return { role: 'user', content };
}

describe('grantedWriteModuleSlugs', () => {
  it('lee el módulo de una concesión guardada', () => {
    expect(
      grantedWriteModuleSlugs([userTurn('Registra el café'), grant('finance')]),
    ).toEqual(['finance']);
  });

  it('sin concesiones no hay escrituras cargadas', () => {
    expect(grantedWriteModuleSlugs([])).toEqual([]);
    expect(grantedWriteModuleSlugs([userTurn('Hola')])).toEqual([]);
  });

  it('una negativa no concede nada', () => {
    const messages = [
      toolMessage(
        JSON.stringify({
          ok: false,
          error: 'MODULE_NOT_ACTIVE',
          message: 'El módulo «agenda» no está activo en tu cuenta.',
        }),
      ),
    ];

    expect(grantedWriteModuleSlugs(messages)).toEqual([]);
  });

  it('ignora otros resultados de herramientas y los mensajes que no lo son', () => {
    const messages: AiConversationMessage[] = [
      userTurn('Registra el café'),
      {
        role: 'tool',
        name: 'finance_monthly_summary',
        toolCallId: 'read-1',
        content: JSON.stringify({ ok: true, moduleSlug: 'finance' }),
      },
      {
        role: 'assistant',
        name: REQUEST_WRITE_TOOLS_ID,
        content: JSON.stringify({ ok: true, moduleSlug: 'agenda' }),
      },
    ];

    expect(grantedWriteModuleSlugs(messages)).toEqual([]);
  });

  it('no repite un módulo concedido dos veces', () => {
    const messages = [
      grant('finance'),
      userTurn('Otra cosa'),
      grant('finance'),
    ];

    expect(grantedWriteModuleSlugs(messages)).toEqual(['finance']);
  });

  it('conserva la concesión de hace más de 24 mensajes', () => {
    const messages: AiConversationMessage[] = [
      grant('finance'),
      ...Array.from({ length: 30 }, (_, index) => userTurn(`Mensaje ${index}`)),
    ];

    expect(grantedWriteModuleSlugs(messages)).toEqual(['finance']);
  });

  it('ignora un resultado guardado sin módulo', () => {
    expect(
      grantedWriteModuleSlugs([toolMessage(JSON.stringify({ ok: true }))]),
    ).toEqual([]);
  });
});
