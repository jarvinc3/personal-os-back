import { HttpStatus } from '@nestjs/common';
import {
  AI_CHAT_DAILY_LIMIT_CODE,
  aiChatDailyLimitError,
  aiChatDailyLimitMessage,
  aiChatDayBounds,
} from './ai-daily-message-limit';

describe('aiChatDayBounds', () => {
  it('cuenta el día en la zona del usuario, no en UTC', () => {
    const bounds = aiChatDayBounds({
      now: new Date('2026-12-08T02:30:00.000Z'),
      timezone: 'America/Santo_Domingo',
    });

    // 02:30 UTC del día 8 son las 22:30 del día 7 en Santo Domingo (UTC-4).
    expect(bounds.from.toISOString()).toBe('2026-12-07T04:00:00.000Z');
    expect(bounds.to.toISOString()).toBe('2026-12-08T04:00:00.000Z');
  });

  it('sin zona guardada usa UTC', () => {
    const bounds = aiChatDayBounds({
      now: new Date('2026-12-08T02:30:00.000Z'),
      timezone: null,
    });

    expect(bounds.from.toISOString()).toBe('2026-12-08T00:00:00.000Z');
    expect(bounds.to.toISOString()).toBe('2026-12-09T00:00:00.000Z');
  });

  it('cruza el fin de mes sin saltarse días', () => {
    const bounds = aiChatDayBounds({
      now: new Date('2026-12-31T18:00:00.000Z'),
      timezone: 'UTC',
    });

    expect(bounds.from.toISOString()).toBe('2026-12-31T00:00:00.000Z');
    expect(bounds.to.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});

describe('aiChatDailyLimitError', () => {
  it('responde 429 con el código propio y el límite en el texto', () => {
    const error = aiChatDailyLimitError(50);

    expect(error.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(error.getResponse()).toEqual({
      code: AI_CHAT_DAILY_LIMIT_CODE,
      message: aiChatDailyLimitMessage(50),
    });
  });
});
