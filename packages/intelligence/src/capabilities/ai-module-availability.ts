import type { PrismaService } from '@personal-os/database';

/** El módulo de IA en `modules`: su interruptor decide si el agente actúa. */
export const AI_MODULE_SLUG = 'ai';

export async function isAiModuleEnabled(
  prisma: PrismaService,
  userId: string,
): Promise<boolean> {
  const enabled = await prisma.userModule.findFirst({
    where: {
      userId,
      isEnabled: true,
      module: { slug: AI_MODULE_SLUG },
    },
    select: { id: true },
  });
  return Boolean(enabled);
}
