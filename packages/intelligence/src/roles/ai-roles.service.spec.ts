import type { ConfigService } from '@nestjs/config';
import type { Env } from '@personal-os/config';
import type { PrismaService } from '@personal-os/database';
import { AiRolesService } from './ai-roles.service';

/**
 * `user_roles` en memoria: la lectura bloqueada devuelve los ADMIN actuales y
 * el upsert los actualiza, igual que la base después de confirmar.
 */
function setup({ admins }: { admins: string[] }) {
  let adminIds = [...admins];
  const tx = {
    $queryRaw: jest.fn(() =>
      Promise.resolve(adminIds.map((userId) => ({ userId }))),
    ),
    userRole: {
      upsert: jest.fn(
        (args: { where: { userId: string }; update: { role: string } }) => {
          adminIds = adminIds.filter((id) => id !== args.where.userId);
          if (args.update.role === 'ADMIN') {
            adminIds = [...adminIds, args.where.userId];
          }
          return Promise.resolve({
            userId: args.where.userId,
            role: args.update.role,
          });
        },
      ),
    },
  };
  const prisma = {
    user: {
      findUnique: jest.fn(() => Promise.resolve({ id: 'user-2' })),
    },
    $transaction: jest.fn((callback: (client: unknown) => Promise<unknown>) =>
      callback(tx),
    ),
  };
  const config = { get: jest.fn() } as unknown as ConfigService<Env, true>;
  return {
    service: new AiRolesService(prisma as unknown as PrismaService, config),
    tx,
    adminIds: () => adminIds,
  };
}

describe('AiRolesService', () => {
  it('asigna un rol a una cuenta sin fila en user_roles', async () => {
    const fixture = setup({ admins: ['admin-1'] });

    await expect(
      fixture.service.setRole('user-2', 'CONTRIBUTOR', 'admin-1'),
    ).resolves.toEqual({ userId: 'user-2', role: 'CONTRIBUTOR' });

    expect(fixture.tx.userRole.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-2' },
        create: {
          userId: 'user-2',
          role: 'CONTRIBUTOR',
          grantedBy: 'admin-1',
        },
        update: expect.objectContaining({
          role: 'CONTRIBUTOR',
          grantedBy: 'admin-1',
        }),
      }),
    );
    expect(fixture.adminIds()).toEqual(['admin-1']);
  });

  it('promueve a ADMIN y deja registrado quién lo otorgó', async () => {
    const fixture = setup({ admins: ['admin-1'] });

    await expect(
      fixture.service.setRole('user-2', 'ADMIN', 'admin-1'),
    ).resolves.toEqual({ userId: 'user-2', role: 'ADMIN' });

    const [upsert] = fixture.tx.userRole.upsert.mock.calls[0] as unknown as [
      { update: { grantedAt: Date } },
    ];
    expect(upsert.update.grantedAt).toBeInstanceOf(Date);
    expect(fixture.adminIds()).toEqual(['admin-1', 'user-2']);
  });

  it('promueve a ADMIN aunque todavía no exista ningún ADMIN', async () => {
    const fixture = setup({ admins: [] });

    await expect(
      fixture.service.setRole('user-2', 'ADMIN', 'user-1'),
    ).resolves.toEqual({ userId: 'user-2', role: 'ADMIN' });
    expect(fixture.adminIds()).toEqual(['user-2']);
  });
});
