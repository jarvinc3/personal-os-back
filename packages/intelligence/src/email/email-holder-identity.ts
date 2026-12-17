import type { PrismaService } from '@personal-os/database';

/** Lo mínimo del perfil del titular que usa el enmascaramiento de PII. */
export type EmailHolderIdentity = {
  readonly holderNames: readonly string[];
  readonly holderEmails: readonly string[];
};

/** Lee el nombre y el correo del titular para enmascararlos antes de la IA. */
export async function readEmailHolderIdentity(
  prisma: PrismaService,
  userId: string,
): Promise<EmailHolderIdentity> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { fullName: true, email: true },
  });
  return {
    holderNames: user?.fullName ? [user.fullName] : [],
    holderEmails: user?.email ? [user.email] : [],
  };
}
