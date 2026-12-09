import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
  RequestTimeoutException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { TimeoutError } from 'rxjs';
import {
  CONVERSATION_STREAM_ERROR_CODE,
  conversationStreamError,
  conversationTurnTimeoutError,
  settleConversationTurnWithDeadline,
} from './ai-conversation-stream';
import { aiDailyCostLimitError } from '../../inference/application/ai-daily-cost-limit';

describe('settleConversationTurnWithDeadline', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('marca el turno como completado cuando responde antes del plazo', async () => {
    await expect(
      settleConversationTurnWithDeadline(Promise.resolve('ok'), 1_000),
    ).resolves.toEqual({ kind: 'completed', answer: 'ok' });
  });

  it('devuelve el fallo del turno en vez de rechazar', async () => {
    const failure = new ServiceUnavailableException('sin proveedor');

    await expect(
      settleConversationTurnWithDeadline(Promise.reject(failure), 1_000),
    ).resolves.toEqual({ kind: 'failed', error: failure });
  });

  it('devuelve timedOut al vencer el plazo sin esperar al turno', async () => {
    const pending = settleConversationTurnWithDeadline(
      new Promise(() => undefined),
      45_000,
    );

    await jest.advanceTimersByTimeAsync(45_000);

    await expect(pending).resolves.toEqual({ kind: 'timedOut' });
  });

  it('no deja el temporizador vivo cuando el turno termina antes', async () => {
    const pending = settleConversationTurnWithDeadline(
      Promise.resolve('ok'),
      45_000,
    );
    await expect(pending).resolves.toEqual({ kind: 'completed', answer: 'ok' });

    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('conversationStreamError', () => {
  it('traduce el plazo vencido a TURN_TIMEOUT', () => {
    expect(conversationTurnTimeoutError().code).toBe(
      CONVERSATION_STREAM_ERROR_CODE.TURN_TIMEOUT,
    );
    expect(
      conversationStreamError(new RequestTimeoutException('tarde')).code,
    ).toBe(CONVERSATION_STREAM_ERROR_CODE.TURN_TIMEOUT);
    expect(conversationStreamError(new TimeoutError()).code).toBe(
      CONVERSATION_STREAM_ERROR_CODE.TURN_TIMEOUT,
    );
  });

  it('traduce el fallo del proveedor a PROVIDER_UNAVAILABLE', () => {
    expect(
      conversationStreamError(new ServiceUnavailableException('429')).code,
    ).toBe(CONVERSATION_STREAM_ERROR_CODE.PROVIDER_UNAVAILABLE);
  });

  it('separa la conversación ajena del envío inválido', () => {
    expect(conversationStreamError(new NotFoundException('no está')).code).toBe(
      CONVERSATION_STREAM_ERROR_CODE.CONVERSATION_NOT_FOUND,
    );
    expect(
      conversationStreamError(new ConflictException('otro contenido')).code,
    ).toBe(CONVERSATION_STREAM_ERROR_CODE.INVALID_REQUEST);
    expect(conversationStreamError(new BadRequestException('vacío')).code).toBe(
      CONVERSATION_STREAM_ERROR_CODE.INVALID_REQUEST,
    );
  });

  it('traduce el límite diario del chat a su propio código', () => {
    const error = new HttpException(
      { code: 'AI_CHAT_DAILY_LIMIT_REACHED' },
      HttpStatus.TOO_MANY_REQUESTS,
    );

    expect(conversationStreamError(error)).toMatchObject({
      code: CONVERSATION_STREAM_ERROR_CODE.AI_CHAT_DAILY_LIMIT_REACHED,
    });
  });

  it('separa el freno de gasto del tope de mensajes', () => {
    expect(conversationStreamError(aiDailyCostLimitError())).toMatchObject({
      code: CONVERSATION_STREAM_ERROR_CODE.AI_DAILY_COST_LIMIT_REACHED,
      message: expect.stringContaining('tope diario de gasto'),
    });
  });

  it('no filtra el detalle técnico en el mensaje al usuario', () => {
    const failure = conversationStreamError(
      new ServiceUnavailableException('PROVIDER_COOLDOWN groq 429'),
    );

    expect(failure.message).not.toContain('groq');
    expect(failure.message).not.toContain('PROVIDER_COOLDOWN');
    expect(failure.message.length).toBeGreaterThan(0);
  });

  it('cae en INTERNAL ante un fallo desconocido', () => {
    expect(conversationStreamError(new Error('prisma caído')).code).toBe(
      CONVERSATION_STREAM_ERROR_CODE.INTERNAL,
    );
  });
});
