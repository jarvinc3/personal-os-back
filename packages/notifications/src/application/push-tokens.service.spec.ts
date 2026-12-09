import { ConflictException } from '@nestjs/common';
import type { PushToken } from '@personal-os/database';
import type { NotificationsRepository } from '../infrastructure/notifications.repository';
import { PUSH_TOKEN_IN_USE, PushTokensService } from './push-tokens.service';

const REGISTERED_TOKEN = {
  id: 'token-1',
  userId: 'alice',
  platform: 'web',
  token: 'device-token',
  isActive: true,
  createdAt: new Date('2026-12-08T00:00:00.000Z'),
} satisfies PushToken;

function repositoryWith(registerPushToken: jest.Mock): NotificationsRepository {
  return { registerPushToken } as unknown as NotificationsRepository;
}

describe('PushTokensService', () => {
  it('devuelve el token registrado para quien llama', async () => {
    const registerPushToken = jest.fn().mockResolvedValue({
      kind: 'registered',
      pushToken: REGISTERED_TOKEN,
    });
    const service = new PushTokensService(repositoryWith(registerPushToken));

    const registered = await service.register('alice', {
      platform: 'web',
      token: 'device-token',
    });

    expect(registered).toEqual(REGISTERED_TOKEN);
    expect(registerPushToken).toHaveBeenCalledWith({
      userId: 'alice',
      token: 'device-token',
      platform: 'web',
    });
  });

  it('rechaza con 409 y código PUSH_TOKEN_IN_USE el token de otra cuenta', async () => {
    const registerPushToken = jest
      .fn()
      .mockResolvedValue({ kind: 'owned-by-another-user' });
    const service = new PushTokensService(repositoryWith(registerPushToken));

    const failure = service.register('bob', {
      platform: 'web',
      token: 'device-token',
    });

    await expect(failure).rejects.toBeInstanceOf(ConflictException);
    await expect(failure).rejects.toMatchObject({
      response: { code: PUSH_TOKEN_IN_USE },
    });
  });
});
