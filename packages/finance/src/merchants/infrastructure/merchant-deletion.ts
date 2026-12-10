import type {
  FinMerchantDuplicateDismissal,
  Prisma,
} from '@personal-os/database';
import {
  DELETION_MODEL,
  toDeletionValues,
  type DeletionSnapshot,
} from '../../shared/domain/deletion-snapshot';

/** El comercio con todo lo que el borrado se lleva, leído antes de tocarlo. */
export type MerchantDeletionSource = {
  merchant: Prisma.FinMerchantGetPayload<{ include: { aliases: true } }>;
  dismissals: readonly FinMerchantDuplicateDismissal[];
  linkedMovementIds: readonly string[];
  linkedRecurringPatternIds: readonly string[];
};

/**
 * El comercio, sus alias y sus pares descartados. Los movimientos y los
 * patrones recurrentes que lo apuntaban van aparte: la base les anula el enlace
 * y vuelven a él al restaurar, con el nombre que conservaron mientras estuvo
 * borrado.
 */
export function merchantDeletionSnapshot(
  source: MerchantDeletionSource,
): DeletionSnapshot {
  const { merchant, dismissals, linkedMovementIds, linkedRecurringPatternIds } =
    source;
  return {
    rows: [
      {
        model: DELETION_MODEL.merchant,
        // Los alias viajan como filas propias, no como relación anidada.
        values: toDeletionValues({ ...merchant, aliases: undefined }),
      },
      ...merchant.aliases.map((alias) => ({
        model: DELETION_MODEL.merchantAlias,
        values: toDeletionValues(alias),
      })),
      ...dismissals.map((dismissal) => ({
        model: DELETION_MODEL.merchantDuplicateDismissal,
        values: toDeletionValues(dismissal),
      })),
    ],
    merchantsCleared: [
      ...linkedMovementIds.map((rowId) => ({
        model: DELETION_MODEL.transaction,
        rowId,
        merchantId: merchant.id,
      })),
      ...linkedRecurringPatternIds.map((rowId) => ({
        model: DELETION_MODEL.recurringPattern,
        rowId,
        merchantId: merchant.id,
      })),
    ],
  };
}
