import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@personal-os/config';
import { PrismaService } from '@personal-os/database';
import { AiConversationStore } from './ai-conversation.store';
import {
  aiChatDailyLimitError,
  aiChatDayBounds,
} from './ai-daily-message-limit';

/**
 * Aplica el tope de mensajes del agente por usuario y día. Cuenta los mensajes
 * ya guardados del día del usuario, así que repetir un `clientMessageId` no
 * suma.
 */
@Injectable()
export class AiDailyMessageLimit {
  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly conversations: AiConversationStore,
    private readonly prisma: PrismaService,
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
    const timezone = await this.profileTimezone(userId);
    const { from, to } = aiChatDayBounds({ now, timezone });
    const sentToday = await this.conversations.countUserMessages({
      userId,
      from,
      to,
    });
    if (sentToday >= limit) {
      throw aiChatDailyLimitError();
    }
  }

  /** Zona del perfil, la misma que usan las demás reglas diarias de la IA. */
  private async profileTimezone(userId: string): Promise<string | null> {
    const profile = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    return profile?.timezone ?? null;
  }
}
