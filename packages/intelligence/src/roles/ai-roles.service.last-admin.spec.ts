import { ConfigService } from '@nestjs/config';
import { NotFoundException } from '@nestjs/common';
import type { Env } from '@personal-os/config';
import type { PrismaService } from '@personal-os/database';
import { AiRolesService } from './ai-roles.service';

/**
 * Un `user_roles` en memoria: la lectura bloqueada devuelve los ADMIN que hay
 * en ese momento y el upsert los actualiza, igual que la base después de que
 * el bloqueo serialice dos degradaciones.
 */
function setup(admins: string[], targetExists = true) {
  let adminIds = [...admins];
  const tx = {
    $queryRaw: jest.fn(() =>
      Promise.resolve(adminIds.map((id) => ({ userId: id }))),
    ),
    userRole: {
      upsert: jest.fn(
        (args: { where: { userId: string }; update: { role: string } }) => {
          adminIds = adminIds.filter((id) => id !== args.where.userId);
          if (args.update.role === 'ADMIN') {
            adminIds = [...adminIds, args.where.userId];
          }
          return Promise.resolve({ userId: args.where.userId });
        },
      ),
    },
  };
  const prisma = {
    user: {
      findUnique: jest.fn(() =>
        Promise.resolve(targetExists ? { id: 'user-1' } : null),
      ),
    },
    $transaction: jest.fn((callback: (client: unknown) => Promise<unknown>) =>
      callback(tx),
    ),
  };
  const config = { get: jest.fn() } as unknown as ConfigService<Env, true>;
  const service = new AiRolesService(
    prisma as unknown as PrismaService,
    config,
  );
  return { service, tx, prisma, adminIds: () => adminIds };
}

describe('AiRolesService y el último ADMIN', () => {
  it('degrada un ADMIN cuando quedan dos y deja uno', async () => {
    const fixture = setup(['user-1', 'user-2']);

    await expect(
      fixture.service.setRole('user-1', 'USER', 'user-2'),
    ).resolves.toEqual({ userId: 'user-1' });
    expect(fixture.adminIds()).toEqual(['user-2']);
  });

  it('responde 409 y no escribe cuando el ADMIN es el último', async () => {
    const fixture = setup(['user-1']);

    await expect(
      fixture.service.setRole('user-1', 'USER', 'user-2'),
    ).rejects.toMatchObject({
      status: 409,
      response: { message: 'Debe permanecer al menos un ADMIN' },
    });
    expect(fixture.tx.userRole.upsert).not.toHaveBeenCalled();
    expect(fixture.adminIds()).toEqual(['user-1']);
  });

  it('bloquea las filas ADMIN dentro de la misma transacción de la escritura', async () => {
    const fixture = setup(['user-1', 'user-2']);

    await fixture.service.setRole('user-1', 'ADMIN', 'user-2');

    expect(fixture.prisma.$transaction).toHaveBeenCalledTimes(1);
    const [query] = fixture.tx.$queryRaw.mock.calls[0] as unknown as [
      TemplateStringsArray,
    ];
    expect(query.join('')).toMatch(/"role" = 'ADMIN'\s+FOR UPDATE/);
    expect(fixture.tx.userRole.upsert).toHaveBeenCalledTimes(1);
  });

  it('serializa dos degradaciones: la segunda ya no puede dejar cero ADMIN', async () => {
    const fixture = setup(['user-1', 'user-2']);

    await expect(
      fixture.service.setRole('user-1', 'USER', 'user-2'),
    ).resolves.toEqual({ userId: 'user-1' });
    await expect(
      fixture.service.setRole('user-2', 'USER', 'user-1'),
    ).rejects.toMatchObject({ status: 409 });

    expect(fixture.adminIds()).toEqual(['user-2']);
  });

  it('asigna CONTRIBUTOR a un usuario sin rol aunque haya un solo ADMIN', async () => {
    const fixture = setup(['user-1']);

    await expect(
      fixture.service.setRole('user-2', 'CONTRIBUTOR', 'user-1'),
    ).resolves.toEqual({ userId: 'user-2' });
    expect(fixture.adminIds()).toEqual(['user-1']);
  });

  it('responde 404 sin abrir transacción cuando el usuario no existe', async () => {
    const fixture = setup(['user-1'], false);

    await expect(
      fixture.service.setRole('user-2', 'USER', 'user-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(fixture.prisma.$transaction).not.toHaveBeenCalled();
  });
});
