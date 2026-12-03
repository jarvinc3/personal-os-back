import { ServiceUnavailableException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { TIMEOUT_MS_KEY } from '@personal-os/core';
import { AiConversationController } from './ai-conversation.controller';

function timeoutFor(method: string): number | undefined {
  const handler: unknown = Object.getOwnPropertyDescriptor(
    AiConversationController.prototype,
    method,
  )?.value;
  return typeof handler === 'function'
    ? Reflect.getMetadata(TIMEOUT_MS_KEY, handler)
    : undefined;
}

type StreamEvent = { type: string } & Record<string, unknown>;

function fakeResponse() {
  const chunks: string[] = [];
  const response = {
    writableEnded: false,
    status: jest.fn(),
    setHeader: jest.fn(),
    flushHeaders: jest.fn(),
    write: jest.fn((chunk: string) => {
      chunks.push(chunk);
      return true;
    }),
    end: jest.fn(() => {
      response.writableEnded = true;
    }),
    on: jest.fn(),
  };
  const write = response.write;
  const events = (): StreamEvent[] =>
    chunks
      .filter((chunk) => chunk.startsWith('event:'))
      .map((chunk) => {
        const [, dataLine] = chunk.trimEnd().split('\n');
        return JSON.parse(dataLine.replace('data: ', '')) as StreamEvent;
      });
  return { response, chunks, events, write };
}

type SendMessageHandler = (input: {
  onEvent?: (event: StreamEvent) => void;
}) => Promise<unknown>;

function controllerWith(sendMessage: jest.Mock) {
  return new AiConversationController(
    {} as never,
    { sendMessage } as never,
    {} as never,
  );
}

async function sendStreamedMessage({
  controller,
  response,
}: {
  controller: AiConversationController;
  response: ReturnType<typeof fakeResponse>['response'];
}): Promise<void> {
  await controller.sendMessage(
    'user-1',
    'conversation-1',
    { content: '¿Cómo voy con Alimentación?', stream: true },
    {} as Request,
    response as unknown as Response,
  );
}

describe('AiConversationController', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('da a las rutas del agente el tope que cubre varias rondas de herramientas', () => {
    expect(timeoutFor('create')).toBe(30_000);
  });

  it('deja el tope de la ruta de mensajes por encima del plazo del stream de 45 s', () => {
    expect(timeoutFor('sendMessage')).toBe(60_000);
  });

  it('deja las lecturas y el borrado en el límite global', () => {
    expect(timeoutFor('list')).toBeUndefined();
    expect(timeoutFor('latest')).toBeUndefined();
    expect(timeoutFor('get')).toBeUndefined();
    expect(timeoutFor('remove')).toBeUndefined();
  });

  it('cierra el stream con done cuando el turno termina', async () => {
    const { response, events, chunks } = fakeResponse();
    const sendMessage: jest.Mock = jest.fn(
      (input: Parameters<SendMessageHandler>[0]) => {
        input.onEvent?.({ type: 'start', conversationId: 'conversation-1' });
        input.onEvent?.({ type: 'chunk', content: 'Vas al 117 %.' });
        return Promise.resolve({
          conversationId: 'conversation-1',
          answer: 'Vas al 117 %.',
          provider: 'Groq',
          model: 'model-1',
        });
      },
    );

    await sendStreamedMessage({
      controller: controllerWith(sendMessage),
      response,
    });

    expect(events().map((event) => event.type)).toEqual([
      'start',
      'chunk',
      'done',
    ]);
    expect(chunks.at(-1)).toContain('event: done');
    expect(response.end).toHaveBeenCalledTimes(1);
  });

  it('cierra el stream con un error tipado cuando el proveedor no responde', async () => {
    const { response, events } = fakeResponse();
    const sendMessage: jest.Mock = jest.fn(
      (input: Parameters<SendMessageHandler>[0]) => {
        input.onEvent?.({ type: 'start', conversationId: 'conversation-1' });
        return Promise.reject(
          new ServiceUnavailableException(
            'Todos los proveedores fallaron: PROVIDER_COOLDOWN groq 429',
          ),
        );
      },
    );

    await sendStreamedMessage({
      controller: controllerWith(sendMessage),
      response,
    });

    const last = events().at(-1);
    expect(last).toMatchObject({ type: 'error', code: 'PROVIDER_UNAVAILABLE' });
    expect(String(last?.message)).not.toContain('PROVIDER_COOLDOWN');
    expect(String(last?.message)).not.toContain('groq');
    expect(response.end).toHaveBeenCalledTimes(1);
  });

  it('anuncia TURN_TIMEOUT y cierra el stream cuando vence el plazo del turno', async () => {
    jest.useFakeTimers();
    const { response, events } = fakeResponse();
    const sendMessage: jest.Mock = jest.fn(
      async (input: Parameters<SendMessageHandler>[0]) => {
        input.onEvent?.({ type: 'start', conversationId: 'conversation-1' });
        return new Promise(() => undefined);
      },
    );

    const pending = sendStreamedMessage({
      controller: controllerWith(sendMessage),
      response,
    });
    await jest.advanceTimersByTimeAsync(45_000);
    await pending;

    expect(events().at(-1)).toMatchObject({
      type: 'error',
      code: 'TURN_TIMEOUT',
    });
    expect(response.end).toHaveBeenCalledTimes(1);
  });
});
