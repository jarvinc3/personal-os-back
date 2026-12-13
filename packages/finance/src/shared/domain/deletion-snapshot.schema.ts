import { z } from 'zod';
import {
  DELETION_MODEL,
  type DeletionModel,
  type DeletionSnapshot,
} from './deletion-snapshot';

/**
 * Los modelos que el diario puede reponer, cerrados: el delegado de Prisma se
 * elige por el nombre que trae el snapshot, así que un modelo de fuera no se
 * acepta. El cast solo le da a zod la tupla no vacía que su firma exige.
 */
const DELETION_MODELS = Object.values(DELETION_MODEL) as [
  DeletionModel,
  ...DeletionModel[],
];

const model = z.enum(DELETION_MODELS);

/** Toda fila guardada conserva su `id`: sin él no se puede reponer. */
const storedValues = z
  .record(z.string(), z.unknown())
  .refine((values) => typeof values.id === 'string' && values.id.length > 0, {
    message: 'la fila no tiene id',
  });

const row = z.object({ model, values: storedValues });

const updated = z.object({
  model,
  id: z.string().min(1),
  values: storedValues,
});

const clearedCategory = z.object({
  transactionId: z.string().min(1),
  categoryId: z.string().min(1),
});

const clearedLink = z.object({
  model,
  rowId: z.string().min(1),
});

/**
 * Lo que `restore` acepta leer del diario. La forma es la de
 * `DeletionSnapshot`; se valida al leer porque la entrada es JSON almacenado y
 * puede venir de un modelo renombrado o de una fila dañada.
 */
export const deletionSnapshotSchema = z.object({
  rows: z.array(row),
  updates: z.array(updated).optional(),
  ledgerReversed: z.array(z.string()).optional(),
  categoriesCleared: z.array(clearedCategory).optional(),
  accountsCleared: z
    .array(clearedLink.extend({ accountId: z.string().min(1) }))
    .optional(),
  merchantsCleared: z
    .array(clearedLink.extend({ merchantId: z.string().min(1) }))
    .optional(),
});

/** El snapshot validado, con el tipo que el resto de la restauración espera. */
export function parseDeletionSnapshot(
  stored: unknown,
): { ok: true; snapshot: DeletionSnapshot } | { ok: false; fields: string[] } {
  const parsed = deletionSnapshotSchema.safeParse(stored);
  if (!parsed.success) {
    return {
      ok: false,
      fields: [
        ...new Set(
          parsed.error.issues.map((issue) =>
            issue.path.length > 0 ? issue.path.join('.') : 'snapshot',
          ),
        ),
      ].slice(0, MAX_REPORTED_FIELDS),
    };
  }
  return { ok: true, snapshot: parsed.data };
}

/** Cuántos campos se nombran en el error; el resto no aporta al cliente. */
const MAX_REPORTED_FIELDS = 5;
