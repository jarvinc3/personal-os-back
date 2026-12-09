import type { PrismaService } from '@personal-os/database';
import { NotificationsRepository } from './notifications.repository';

const INPUT = { userId: 'alice', token: 'device-token', platform: 'web' };

const STORED_TOKEN = {
  id: 'token-1',
  userId: 'alice',
  platform: 'web',
  token: 'device-token',
  isActive: true,
  createdAt: new Date('2026-12-08T00:00:00.000Z'),
};

type PushTokenDelegate = {
  updateMany: jest.Mock;
  findUnique: jest.Mock;
  create: jest.Mock;
};

function repositoryWith(pushToken: Partial<PushTokenDelegate>): {
  repository: NotificationsRepository;
  pushToken: PushTokenDelegate;
} {
  const delegate: PushTokenDelegate = {
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    findUnique: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockResolvedValue(STORED_TOKEN),
    ...pushToken,
  };
  const prisma = { pushToken: delegate } as unknown as PrismaService;
  return {
    repository: new NotificationsRepository(prisma),
    pushToken: delegate,
  };
}

describe('NotificationsRepository.registerPushToken', () => {
  it('reactiva el token del propio usuario sin cambiar de dueño', async () => {
    const { repository, pushToken } = repositoryWith({
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUnique: jest.fn().mockResolvedValue(STORED_TOKEN),
    });

    const registration = await repository.registerPushToken(INPUT);

    expect(registration).toEqual({
      kind: 'registered',
      pushToken: STORED_TOKEN,
    });
    expect(pushToken.updateMany).toHaveBeenCalledWith({
      where: {
        token: 'device-token',
        OR: [{ userId: 'alice' }, { isActive: false }],
      },
      data: { userId: 'alice', platform: 'web', isActive: true },
    });
    expect(pushToken.create).not.toHaveBeenCalled();
  });

  it('crea el token cuando no está registrado', async () => {
    const { repository, pushToken } = repositoryWith({});

    const registration = await repository.registerPushToken(INPUT);

    expect(registration).toEqual({
      kind: 'registered',
      pushToken: STORED_TOKEN,
    });
    expect(pushToken.create).toHaveBeenCalledWith({ data: INPUT });
  });

  it('reclama el token inactivo que dejó otra cuenta al cerrar sesión', async () => {
    const { repository, pushToken } = repositoryWith({
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUnique: jest
        .fn()
        .mockResolvedValue({ ...STORED_TOKEN, userId: 'alice' }),
    });

    const registration = await repository.registerPushToken({
      ...INPUT,
      userId: 'bob',
    });

    expect(registration).toEqual({
      kind: 'registered',
      pushToken: { ...STORED_TOKEN, userId: 'alice' },
    });
    expect(pushToken.updateMany).toHaveBeenCalledWith({
      where: {
        token: 'device-token',
        OR: [{ userId: 'bob' }, { isActive: false }],
      },
      data: { userId: 'bob', platform: 'web', isActive: true },
    });
  });

  it('no reasigna el token activo de otra cuenta', async () => {
    const { repository, pushToken } = repositoryWith({
      create: jest.fn().mockRejectedValue({ code: 'P2002' }),
    });

    const registration = await repository.registerPushToken({
      ...INPUT,
      userId: 'bob',
    });

    expect(registration).toEqual({ kind: 'owned-by-another-user' });
    expect(pushToken.updateMany).toHaveBeenCalledTimes(2);
  });

  it('deja pasar los errores que no son de unicidad', async () => {
    const { repository } = repositoryWith({
      create: jest.fn().mockRejectedValue(new Error('connection reset')),
    });

    await expect(repository.registerPushToken(INPUT)).rejects.toThrow(
      'connection reset',
    );
  });
});
