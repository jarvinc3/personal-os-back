import type { Response } from 'express';
import { ConversationEventStream } from './conversation-event-stream';

function createResponse() {
  const status = jest.fn();
  const setHeader = jest.fn();
  const flushHeaders = jest.fn();
  const end = jest.fn();
  const written: string[] = [];
  const write = jest.fn((chunk: string) => {
    written.push(chunk);
    return true;
  });
  const response = {
    writableEnded: false,
    status,
    setHeader,
    flushHeaders,
    write,
    end,
  };
  return {
    written,
    status,
    setHeader,
    flushHeaders,
    write,
    end,
    response: response as unknown as Response,
  };
}

describe('ConversationEventStream', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('abre el stream con las cabeceras SSE en el primer evento', () => {
    const { response, status, setHeader, flushHeaders } = createResponse();
    const stream = new ConversationEventStream(response);

    expect(stream.hasStarted()).toBe(false);
    stream.write({ type: 'start', conversationId: 'conversation-1' });

    expect(stream.hasStarted()).toBe(true);
    expect(status).toHaveBeenCalledWith(200);
    expect(setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'text/event-stream; charset=utf-8',
    );
    expect(setHeader).toHaveBeenCalledWith('X-Accel-Buffering', 'no');
    expect(flushHeaders).toHaveBeenCalled();
  });

  it('escribe cada evento con su nombre y su JSON', () => {
    const { response, written } = createResponse();
    const stream = new ConversationEventStream(response);

    stream.write({ type: 'status', message: 'Consultando tus datos…' });

    expect(written).toContain(
      'event: status\ndata: {"type":"status","message":"Consultando tus datos…"}\n\n',
    );
  });

  it('manda comentarios de latido sin data para que el cliente los ignore', () => {
    const { response, written } = createResponse();
    const stream = new ConversationEventStream(response);
    stream.write({ type: 'start', conversationId: 'conversation-1' });

    jest.advanceTimersByTime(15_000);

    expect(written).toContain(': keep-alive\n\n');
  });

  it('cierra la respuesta y deja de escribir después', () => {
    const { response, written, end, write } = createResponse();
    const stream = new ConversationEventStream(response);
    stream.write({ type: 'start', conversationId: 'conversation-1' });
    const writesBeforeClose = write.mock.calls.length;

    stream.close();
    stream.write({ type: 'chunk', content: 'tarde' });
    jest.advanceTimersByTime(60_000);

    expect(end).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(writesBeforeClose);
    expect(written).toHaveLength(1);
  });

  it('no abre nada cuando el turno falla antes del primer evento', () => {
    const { response, flushHeaders, end } = createResponse();
    const stream = new ConversationEventStream(response);

    stream.close();

    expect(flushHeaders).not.toHaveBeenCalled();
    expect(end).not.toHaveBeenCalled();
  });

  it('deja de escribir cuando el cliente se va y el turno sigue', () => {
    const { response, written, end } = createResponse();
    const stream = new ConversationEventStream(response);
    stream.write({ type: 'start', conversationId: 'conversation-1' });

    stream.markClientClosed();
    stream.write({ type: 'chunk', content: 'sin nadie' });
    stream.close();

    expect(written).toHaveLength(1);
    expect(end).not.toHaveBeenCalled();
  });
});
