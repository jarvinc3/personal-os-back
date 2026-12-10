import { DAY_MS } from '@personal-os/contracts';
import type { Prisma } from '@personal-os/database';
import { reviewQueuePendingMessageFilter } from '../evidence/review-queue.util';

/**
 * El cuerpo crudo de un correo se borra a los 7 días de importarlo, en todos los
 * entornos. Mientras el correo siga pendiente en la cola de revisión se conserva,
 * y la primera purga posterior a su salida lo borra.
 */
export const RAW_BODY_RETENTION_DAYS = 7;

/** Instante en que vence el cuerpo crudo de un correo importado en `importedAt`. */
export function rawBodyRetentionExpiresAt(importedAt: Date): Date {
  return new Date(importedAt.getTime() + RAW_BODY_RETENTION_DAYS * DAY_MS);
}

/** Un correo importado antes de este instante ya cumplió su retención. */
export function rawBodyRetentionCutoff(now: Date): Date {
  return new Date(now.getTime() - RAW_BODY_RETENTION_DAYS * DAY_MS);
}

/**
 * Cuerpos crudos que borra la purga: los importados antes del corte, salvo los
 * que siguen pendientes en la cola de revisión.
 */
export function purgeableRawBodyFilter({
  now,
  reviewedMessageIds,
}: {
  now: Date;
  reviewedMessageIds: readonly string[];
}): Prisma.AiEmailMessageContentWhereInput {
  return {
    rawBody: { not: null },
    message: {
      createdAt: { lte: rawBodyRetentionCutoff(now) },
      NOT: reviewQueuePendingMessageFilter(reviewedMessageIds),
    },
  };
}
