import { Injectable } from '@nestjs/common';
import { clampPageLimit, decodeCursor } from '@personal-os/core';
import type {
  NotificationChannel,
  Prisma,
  PushToken,
} from '@personal-os/database';
import { PrismaService } from '@personal-os/database';
import type { ListNotificationsQueryDto } from '../presentation/dto/list-notifications-query.dto';

/** Prisma P2002: another request inserted the same `push_tokens.token`. */
const PUSH_TOKEN_UNIQUE_VIOLATION = 'P2002';

export type PushTokenRegistration =
  | { kind: 'registered'; pushToken: PushToken }
  | { kind: 'owned-by-another-user' };

type PushTokenRegistrationInput = {
  userId: string;
  token: string;
  platform: string;
};

@Injectable()
export class NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  createNotification(
    data: {
      userId: string;
      type: string;
      channel: NotificationChannel;
      title: string;
      body: string;
      data?: Record<string, unknown>;
    },
    tx?: Prisma.TransactionClient,
  ) {
    return (tx ?? this.prisma).notification.create({
      data: {
        userId: data.userId,
        type: data.type,
        channel: data.channel,
        title: data.title,
        body: data.body,
        data: (data.data ?? {}) as Prisma.InputJsonValue,
      },
    });
  }

  findById(id: string) {
    return this.prisma.notification.findUnique({ where: { id } });
  }

  findByUser(userId: string, query: ListNotificationsQueryDto) {
    const limit = clampPageLimit(query.limit);
    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : null;
    const channel = query.channel ?? 'IN_APP';

    const baseWhere: Prisma.NotificationWhereInput = {
      userId,
      channel,
      ...(query.unreadOnly ? { isRead: false } : {}),
    };
    const cursorDate = cursorPoint ? new Date(cursorPoint.key) : null;
    const where: Prisma.NotificationWhereInput =
      cursorPoint && cursorDate
        ? {
            AND: [
              baseWhere,
              {
                OR: [
                  { createdAt: { lt: cursorDate } },
                  { createdAt: cursorDate, id: { lt: cursorPoint.id } },
                ],
              },
            ],
          }
        : baseWhere;

    return this.prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
  }

  countUnread(userId: string, channel: NotificationChannel = 'IN_APP') {
    return this.prisma.notification.count({
      where: { userId, channel, isRead: false },
    });
  }

  markAsRead(id: string, userId: string) {
    return this.prisma.notification.update({
      where: { id, userId },
      data: { isRead: true, sentAt: new Date() },
    });
  }

  markAllAsRead(userId: string, channel: NotificationChannel = 'IN_APP') {
    return this.prisma.notification.updateMany({
      where: { userId, channel, isRead: false },
      data: { isRead: true, sentAt: new Date() },
    });
  }

  /** Ids sin leer, del más viejo al más nuevo, para deshacer un marcar todo. */
  async listUnreadIds(
    userId: string,
    channel: NotificationChannel,
    limit: number,
  ): Promise<string[]> {
    const rows = await this.prisma.notification.findMany({
      where: { userId, channel, isRead: false },
      orderBy: { createdAt: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  markManyAsRead(userId: string, ids: readonly string[]) {
    return this.prisma.notification.updateMany({
      where: { userId, id: { in: [...ids] } },
      data: { isRead: true, sentAt: new Date() },
    });
  }

  /** La inversa de marcar leídas: no toca `sentAt`, que la lectura ya escribió. */
  markManyAsUnread(userId: string, ids: readonly string[]) {
    return this.prisma.notification.updateMany({
      where: { userId, id: { in: [...ids] } },
      data: { isRead: false },
    });
  }

  readStateByIds(userId: string, ids: readonly string[]) {
    return this.prisma.notification.findMany({
      where: { userId, id: { in: [...ids] } },
      select: { id: true, isRead: true },
    });
  }

  /**
   * A token is claimed only by its owner or by whoever takes a device its owner
   * released (logout deactivates the token). An active token of another user is
   * never reassigned: its pushes would land on that user's device under the
   * new session.
   */
  async registerPushToken({
    userId,
    token,
    platform,
  }: PushTokenRegistrationInput): Promise<PushTokenRegistration> {
    const claimed = await this.claimPushToken({ userId, token, platform });
    if (claimed) {
      return { kind: 'registered', pushToken: claimed };
    }

    try {
      const created = await this.prisma.pushToken.create({
        data: { userId, token, platform },
      });
      return { kind: 'registered', pushToken: created };
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      // Another request inserted the same token between the claim and the
      // create; a second claim decides whether it is ours or someone else's.
      const retried = await this.claimPushToken({ userId, token, platform });
      if (!retried) {
        return { kind: 'owned-by-another-user' };
      }
      return { kind: 'registered', pushToken: retried };
    }
  }

  private async claimPushToken({
    userId,
    token,
    platform,
  }: PushTokenRegistrationInput): Promise<PushToken | null> {
    const { count } = await this.prisma.pushToken.updateMany({
      where: { token, OR: [{ userId }, { isActive: false }] },
      data: { userId, platform, isActive: true },
    });
    if (count === 0) {
      return null;
    }
    return this.prisma.pushToken.findUnique({ where: { token } });
  }

  deactivatePushToken(token: string, userId: string) {
    return this.prisma.pushToken.updateMany({
      where: {
        token,
        userId,
      },
      data: { isActive: false },
    });
  }

  deactivatePushTokenByToken(token: string) {
    return this.prisma.pushToken.updateMany({
      where: { token },
      data: { isActive: false },
    });
  }

  findActivePushTokens(userId: string) {
    return this.prisma.pushToken.findMany({
      where: {
        userId,
        isActive: true,
      },
      select: {
        token: true,
        platform: true,
      },
    });
  }

  countAllForUser(userId: string) {
    return this.prisma.notification.count({ where: { userId } });
  }

  countAllPushTokensForUser(userId: string) {
    return this.prisma.pushToken.count({ where: { userId } });
  }

  deleteByIdForUser(id: string, userId: string) {
    return this.prisma.notification.deleteMany({ where: { id, userId } });
  }

  deleteAllForUser(userId: string) {
    return this.prisma.notification.deleteMany({ where: { userId } });
  }

  deleteAllPushTokensForUser(userId: string) {
    return this.prisma.pushToken.deleteMany({ where: { userId } });
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown }).code === PUSH_TOKEN_UNIQUE_VIOLATION;
}
