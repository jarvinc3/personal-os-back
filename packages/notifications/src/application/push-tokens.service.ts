import { ConflictException, Injectable } from '@nestjs/common';
import { RegisterPushTokenDto } from '../presentation/dto/register-push-token.dto';
import { NotificationsRepository } from '../infrastructure/notifications.repository';

export const PUSH_TOKEN_IN_USE = 'PUSH_TOKEN_IN_USE';
export const PUSH_TOKEN_IN_USE_MESSAGE =
  'Este dispositivo recibe las notificaciones de otra cuenta. Cierra sesión en esa cuenta para usar este dispositivo.';

@Injectable()
export class PushTokensService {
  constructor(private readonly notificationsRepo: NotificationsRepository) {}

  async register(userId: string, dto: RegisterPushTokenDto) {
    const registration = await this.notificationsRepo.registerPushToken({
      userId,
      token: dto.token,
      platform: dto.platform,
    });
    if (registration.kind === 'owned-by-another-user') {
      throw new ConflictException({
        code: PUSH_TOKEN_IN_USE,
        message: PUSH_TOKEN_IN_USE_MESSAGE,
      });
    }
    return registration.pushToken;
  }

  async deactivate(userId: string, token: string) {
    await this.notificationsRepo.deactivatePushToken(token, userId);
    return { success: true };
  }
}
