import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@personal-os/config';
import { AiConversationStore } from './ai-conversation.store';
import {
  aiChatDailyLimitError,
  aiChatDayBounds,
} from './ai-daily-message-limit';

/**
 * Tope de mensajes del agente por usuario y día. Cuenta los mensajes ya
 * guardados del día del usuario, así que repetir un `clientMessageId` no suma.
 */
@Injectable()
export class AiDailyMessageLimit {
  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly conversations: AiConversationStore,
  ) {}

  async assertCanSend({
    userId,
    now = new Date(),
  }: {
    userId: string;
    now?: Date;
  }): Promise<void> {
    const limit = this.config.get('AI_CHAT_DAILY_MESSAGE_LIMIT', {
      infer: true,
    });
    const timezone = await this.conversations.userTimezone(userId);
    const { from, to } = aiChatDayBounds({ now, timezone });
    const sentToday = await this.conversations.countUserMessages({
      userId,
      from,
      to,
    });
    if (sentToday >= limit) {
      throw aiChatDailyLimitError(limit);
    }
  }
}
