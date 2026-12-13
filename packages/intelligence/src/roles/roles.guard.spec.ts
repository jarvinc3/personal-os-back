import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Roles } from './ai-role.decorator';
import { RolesGuard } from './roles.guard';

class AdminOnlyController {
  @Roles('ADMIN')
  list(this: void) {
    return [];
  }
}

class SharedController {
  @Roles('USER', 'CONTRIBUTOR', 'ADMIN')
  read(this: void) {
    return [];
  }
}

class PublicController {
  health(this: void) {
    return 'ok';
  }
}

function build() {
  const findUnique = jest.fn();
  const guard = new RolesGuard(new Reflector(), {
    userRole: { findUnique },
  } as never);
  return { guard, findUnique };
}

/**
 * `getAllAndOverride` lee los metadatos del handler y de la clase reales, así
 * que el contexto apunta a un método de verdad decorado con `@Roles(...)`.
 */
function context({
  handler,
  controller,
  user,
}: {
  handler: () => unknown;
  controller: new () => object;
  user?: { sub?: string };
}) {
  return {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as never;
}

describe('RolesGuard', () => {
  it('deja pasar una ruta sin @Roles aunque no haya usuario', async () => {
    const { guard, findUnique } = build();
    const route = context({
      handler: PublicController.prototype.health,
      controller: PublicController,
    });

    await expect(guard.canActivate(route)).resolves.toBe(true);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('responde 403 cuando no hay usuario autenticado', async () => {
    const { guard, findUnique } = build();
    const route = context({
      handler: AdminOnlyController.prototype.list,
      controller: AdminOnlyController,
    });

    await expect(guard.canActivate(route)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('responde 403 a un USER en una ruta con @Roles(ADMIN)', async () => {
    const { guard, findUnique } = build();
    findUnique.mockResolvedValue({ role: 'USER' });

    await expect(
      guard.canActivate(
        context({
          handler: AdminOnlyController.prototype.list,
          controller: AdminOnlyController,
          user: { sub: 'user-1' },
        }),
      ),
    ).rejects.toThrow(
      new ForbiddenException('No tienes permisos para esta operación'),
    );
    expect(findUnique).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      select: { role: true },
    });
  });

  it('responde 403 a una cuenta sin fila de rol en una ruta con @Roles(ADMIN)', async () => {
    const { guard, findUnique } = build();
    findUnique.mockResolvedValue(null);

    await expect(
      guard.canActivate(
        context({
          handler: AdminOnlyController.prototype.list,
          controller: AdminOnlyController,
          user: { sub: 'user-2' },
        }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('deja pasar a un ADMIN en una ruta con @Roles(ADMIN)', async () => {
    const { guard, findUnique } = build();
    findUnique.mockResolvedValue({ role: 'ADMIN' });

    await expect(
      guard.canActivate(
        context({
          handler: AdminOnlyController.prototype.list,
          controller: AdminOnlyController,
          user: { sub: 'admin-1' },
        }),
      ),
    ).resolves.toBe(true);
  });

  it('deja pasar a un CONTRIBUTOR en una ruta que lo incluye', async () => {
    const { guard, findUnique } = build();
    findUnique.mockResolvedValue({ role: 'CONTRIBUTOR' });

    await expect(
      guard.canActivate(
        context({
          handler: SharedController.prototype.read,
          controller: SharedController,
          user: { sub: 'cont-1' },
        }),
      ),
    ).resolves.toBe(true);
  });
});
