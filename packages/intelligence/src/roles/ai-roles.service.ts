import {
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '@personal-os/config';
import { PrismaService } from '@personal-os/database';
import type { Prisma } from '@personal-os/database';
import type { AiRole } from './ai-role.decorator';

const LAST_ADMIN_MESSAGE = 'Debe permanecer al menos un ADMIN';

@Injectable()
export class AiRolesService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.config.get('NODE_ENV', { infer: true }) !== 'development') {
      return;
    }
    const adminEmail = this.config.get('AI_DEV_ADMIN_EMAIL', { infer: true });
    if (!adminEmail) {
      return;
    }
    const owner = await this.prisma.user.findUnique({
      where: { email: adminEmail },
      select: { id: true },
    });
    if (!owner) {
      return;
    }
    await this.prisma.userRole.upsert({
      where: { userId: owner.id },
      create: { userId: owner.id, role: 'ADMIN' },
      update: { role: 'ADMIN', grantedBy: null },
    });
  }

  async list() {
    const users = await this.prisma.user.findMany({
      select: {
        id: true,
        email: true,
        fullName: true,
        aiRole: { select: { role: true, grantedAt: true, updatedAt: true } },
      },
      orderBy: { email: 'asc' },
    });

    return users.map(({ aiRole, ...user }) => ({
      ...user,
      role: aiRole?.role ?? 'USER',
      grantedAt: aiRole?.grantedAt ?? null,
      updatedAt: aiRole?.updatedAt ?? null,
    }));
  }

  async setRole(userId: string, role: AiRole, grantedBy: string) {
    const target = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!target) {
      throw new NotFoundException('Usuario no encontrado');
    }

    return this.prisma.$transaction(async (tx) => {
      const admins = await lockAdminRoles(tx);
      const isDegradingLastAdmin =
        role !== 'ADMIN' && admins.length === 1 && admins.includes(userId);
      if (isDegradingLastAdmin) {
        throw new ConflictException(LAST_ADMIN_MESSAGE);
      }

      return tx.userRole.upsert({
        where: { userId },
        create: { userId, role, grantedBy },
        update: { role, grantedBy, grantedAt: new Date() },
        select: { userId: true, role: true, grantedBy: true, grantedAt: true },
      });
    });
  }
}

/**
 * Bloquea las filas ADMIN antes de decidir. Dos degradaciones simultáneas se
 * serializan aquí: la segunda espera a que la primera confirme y vuelve a leer
 * las filas que siguen siendo ADMIN, así que ve el conteo ya aplicado. Contar
 * antes de escribir, sin bloqueo, dejaba a la cuenta sin ningún ADMIN.
 */
async function lockAdminRoles(tx: Prisma.TransactionClient): Promise<string[]> {
  const rows = await tx.$queryRaw<Array<{ userId: string }>>`
    SELECT "user_id" AS "userId"
    FROM "user_roles"
    WHERE "role" = 'ADMIN'
    FOR UPDATE
  `;
  return rows.map((row) => row.userId);
}
