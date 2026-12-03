import { HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import type { AiConversationStreamEvent } from '../application/ai.orchestrator';

/** Latido SSE para que proxies y móviles no cierren una conexión quieta. */
const KEEP_ALIVE_INTERVAL_MS = 15_000;
/** Comentario SSE: sin `data:`, ningún cliente lo interpreta como evento. */
const KEEP_ALIVE_COMMENT = ': keep-alive\n\n';
const EVENT_STREAM_HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no',
} as const;

/**
 * Escribe los eventos del turno en la respuesta HTTP. Abre el stream en el
 * primer evento para que un fallo previo (conversación ajena, cuerpo inválido)
 * siga siendo un error HTTP normal, y mantiene la conexión viva con comentarios.
 */
export class ConversationEventStream {
  private started = false;
  private closed = false;
  private terminal = false;
  private keepAlive: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly response: Response) {}

  hasStarted(): boolean {
    return this.started;
  }

  /** `done` o `error` ya escritos: el cliente sabe cómo terminó el turno. */
  hasTerminalEvent(): boolean {
    return this.terminal;
  }

  write(event: AiConversationStreamEvent): void {
    if (this.closed) {
      return;
    }
    if (event.type === 'done' || event.type === 'error') {
      this.terminal = true;
    }
    if (!this.started) {
      this.open();
    }
    if (this.response.writableEnded) {
      return;
    }
    this.response.write(
      `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`,
    );
  }

  /** El cliente se fue: no se escribe nada más y el turno sigue sin salida. */
  markClientClosed(): void {
    this.closed = true;
    this.stopKeepAlive();
  }

  close(): void {
    this.stopKeepAlive();
    if (!this.started || this.closed || this.response.writableEnded) {
      this.closed = true;
      return;
    }
    this.closed = true;
    this.response.end();
  }

  private open(): void {
    this.started = true;
    this.response.status(HttpStatus.OK);
    for (const [name, value] of Object.entries(EVENT_STREAM_HEADERS)) {
      this.response.setHeader(name, value);
    }
    this.response.flushHeaders();
    this.startKeepAlive();
  }

  private startKeepAlive(): void {
    this.keepAlive = setInterval(() => {
      if (this.closed || this.response.writableEnded) {
        return;
      }
      this.response.write(KEEP_ALIVE_COMMENT);
    }, KEEP_ALIVE_INTERVAL_MS);
    this.keepAlive.unref();
  }

  private stopKeepAlive(): void {
    if (!this.keepAlive) {
      return;
    }
    clearInterval(this.keepAlive);
    this.keepAlive = null;
  }
}
