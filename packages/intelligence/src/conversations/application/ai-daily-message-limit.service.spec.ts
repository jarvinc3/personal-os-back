import { AiDailyMessageLimit } from './ai-daily-message-limit.service';
import {
  AI_CHAT_DAILY_LIMIT_CODE,
  aiChatDailyLimitMessage,
} from './ai-daily-message-limit';
import type { AiConversationStore } from './ai-conversation.store';

const NOW = new Date('2026-12-08T15:00:00.000Z');

function setup({
  limit = 50,
  timezone = 'America/Santo_Domingo',
  sentToday = 0,
}: {
  limit?: number;
  timezone?: string | null;
  sentToday?: number;
} = {}) {
  const config = {
    get: jest.fn().mockReturnValue(limit),
  };
  const conversations = {
    userTimezone: jest.fn().mockResolvedValue(timezone),
    countUserMessages: jest.fn().mockResolvedValue(sentToday),
  };
  const service = new AiDailyMessageLimit(
    config as never,
    conversations as unknown as AiConversationStore,
  );
  return { service, config, conversations };
}

describe('AiDailyMessageLimit', () => {
  it('deja pasar mientras quede cupo del día', async () => {
    const { service, conversations } = setup({ sentToday: 49 });

    await expect(
      service.assertCanSend({ userId: 'user-1', now: NOW }),
    ).resolves.toBeUndefined();
    expect(conversations.countUserMessages).toHaveBeenCalledWith({
      userId: 'user-1',
      from: new Date('2026-12-08T04:00:00.000Z'),
      to: new Date('2026-12-09T04:00:00.000Z'),
    });
  });

  it('rechaza con 429 cuando ya envió los 50 del día', async () => {
    const { service } = setup({ sentToday: 50 });

    await expect(
      service.assertCanSend({ userId: 'user-1', now: NOW }),
    ).rejects.toMatchObject({
      status: 429,
      response: {
        code: AI_CHAT_DAILY_LIMIT_CODE,
        message: aiChatDailyLimitMessage(50),
      },
    });
  });

  it('respeta el límite configurado en el entorno', async () => {
    const { service } = setup({ limit: 3, sentToday: 3 });

    await expect(
      service.assertCanSend({ userId: 'user-1', now: NOW }),
    ).rejects.toMatchObject({
      response: { message: aiChatDailyLimitMessage(3) },
    });
  });

  it('sin zona en el perfil cuenta el día en UTC', async () => {
    const { service, conversations } = setup({ timezone: null });

    await service.assertCanSend({ userId: 'user-1', now: NOW });

    expect(conversations.countUserMessages).toHaveBeenCalledWith({
      userId: 'user-1',
      from: new Date('2026-12-08T00:00:00.000Z'),
      to: new Date('2026-12-09T00:00:00.000Z'),
    });
  });
});
