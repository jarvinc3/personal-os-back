import {
  ConflictException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DAY_MS } from '@personal-os/contracts';
import { clampPageLimit, type CursorQueryDto } from '@personal-os/core';
import type { Prisma } from '@personal-os/database';
import { PrismaService } from '@personal-os/database';
import { parseDeletionSnapshot } from '../domain/deletion-snapshot.schema';
import { decodeCursorPosition } from './cursor-window';
import type {
  ClearedAccountLink,
  ClearedCategory,
  ClearedMerchant,
  DeletionEntity,
  DeletionModel,
  DeletionRow,
  DeletionSnapshot,
  UpdatedRow,
} from '../domain/deletion-snapshot';
import {
  DELETION_MODEL,
  MAX_SNAPSHOT_BYTES,
  PARTIAL_OPERATION,
  PARTIAL_OPERATION_MESSAGE,
  RESTORE_CONFLICT,
  RESTORE_CONFLICT_MESSAGE,
  SNAPSHOT_INVALID,
  SNAPSHOT_INVALID_MESSAGE,
  SNAPSHOT_TOO_LARGE,
  snapshotTooLargeMessage,
  type RestoreResult,
} from '../domain/deletion-snapshot';

type DeletionEntry = {
  userId: string;
  entityType: DeletionEntity;
  entityId: string;
  snapshot: DeletionSnapshot;
};

type CreatableDelegate = {
  createMany(args: { data: Array<Record<string, unknown>> }): Promise<unknown>;
};

/** Una fila que la cascada desenlazó y a qué volvía a apuntar. */
type ClearedRow = {
  model: DeletionModel;
  rowId: string;
  targetId: string;
};

/** Filas consecutivas del mismo modelo, listas para un `createMany`. */
type ModelRun = {
  model: DeletionModel;
  values: Array<Record<string, unknown>>;
};

const RETENTION_DAYS = 30;

/** Filas por `createMany`: acota el tamaño de una sola sentencia. */
const RESTORE_BATCH_SIZE = 500;

@Injectable()
export class DeletionJournalRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Guarda el snapshot dentro de la transacción del borrado. El tope se
   * comprueba antes de escribir: un rechazo deja la transacción sin diario y
   * con todas las filas en su sitio.
   */
  async record(tx: Prisma.TransactionClient, entry: DeletionEntry) {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + RETENTION_DAYS * DAY_MS);
    const sizeBytes = Buffer.byteLength(JSON.stringify(entry.snapshot), 'utf8');
    if (sizeBytes > MAX_SNAPSHOT_BYTES) {
      throw new UnprocessableEntityException({
        code: SNAPSHOT_TOO_LARGE,
        message: snapshotTooLargeMessage(sizeBytes),
        sizeBytes,
        maxBytes: MAX_SNAPSHOT_BYTES,
      });
    }
    return tx.finDeletionJournal.create({
      data: {
        userId: entry.userId,
        entityType: entry.entityType,
        entityId: entry.entityId,
        snapshot: entry.snapshot as unknown as Prisma.InputJsonValue,
        operationGroupId: operationGroupIdFromSnapshot(entry.snapshot),
        sizeBytes,
        expiresAt,
      },
    });
  }

  findPending(userId: string, entityType: DeletionEntity, entityId: string) {
    return this.prisma.finDeletionJournal.findFirst({
      where: { userId, entityType, entityId, restoredAt: null },
      orderBy: { deletedAt: 'desc' },
    });
  }

  /**
   * Las entradas pendientes de varias referencias en una sola lectura, para el
   * historial de acciones: una consulta por página, no por fila.
   */
  listPendingFor(
    userId: string,
    refs: readonly { kind: DeletionEntity; id: string }[],
  ) {
    if (refs.length === 0) {
      return Promise.resolve([]);
    }
    return this.prisma.finDeletionJournal.findMany({
      where: {
        userId,
        restoredAt: null,
        OR: refs.map((ref) => ({
          entityType: ref.kind,
          entityId: ref.id,
        })),
      },
      select: {
        entityType: true,
        entityId: true,
        sizeBytes: true,
        deletedAt: true,
      },
      orderBy: { deletedAt: 'desc' },
    });
  }

  listPendingPage(userId: string, query: CursorQueryDto) {
    const limit = clampPageLimit(query.limit);
    const after = decodeCursorPosition(query.cursor);
    return this.prisma.finDeletionJournal.findMany({
      where: {
        userId,
        restoredAt: null,
        ...(after
          ? {
              OR: [
                { deletedAt: { lt: after.date } },
                { deletedAt: after.date, id: { lt: after.id } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        entityType: true,
        entityId: true,
        snapshot: true,
        sizeBytes: true,
        deletedAt: true,
      },
      orderBy: [{ deletedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
  }

  markRestored(tx: Prisma.TransactionClient, id: string, now: Date) {
    return tx.finDeletionJournal.updateMany({
      where: { id, restoredAt: null },
      data: { restoredAt: now },
    });
  }

  /** Drops the entries past their retention window. */
  purgeExpired(now: Date) {
    return this.prisma.finDeletionJournal.deleteMany({
      where: { expiresAt: { lte: now } },
    });
  }

  /**
   * Puts back what a delete removed and closes its journal entry. The caller
   * owns the ledger side, which needs the balance helpers of that capability.
   */
  async restore(input: {
    userId: string;
    entityType: DeletionEntity;
    entityId: string;
    now: Date;
    afterReplay?: (
      tx: Prisma.TransactionClient,
      snapshot: DeletionSnapshot,
    ) => Promise<void>;
  }): Promise<RestoreResult> {
    const { userId, entityType, entityId, now, afterReplay } = input;
    const entry = await this.findPending(userId, entityType, entityId);
    if (!entry) {
      const alreadyRestored = await this.prisma.finDeletionJournal.findFirst({
        where: { userId, entityType, entityId, restoredAt: { not: null } },
        select: { id: true },
      });
      return { count: 0, alreadyRestored: Boolean(alreadyRestored) };
    }
    // La entrada es JSON guardado: se valida antes de elegir un delegado de
    // Prisma con el nombre del modelo que trae.
    const parsed = parseDeletionSnapshot(entry.snapshot);
    if (!parsed.ok) {
      throw new ConflictException({
        code: SNAPSHOT_INVALID,
        message: SNAPSHOT_INVALID_MESSAGE,
        details: { fields: parsed.fields },
      });
    }
    const snapshot = parsed.snapshot;
    assertCompleteOperation(entry.operationGroupId, snapshot);
    try {
      await this.prisma.$transaction(async (tx) => {
        await this.replayRows(tx, snapshot.rows);
        await this.applyUpdates(tx, snapshot.updates ?? []);
        await this.restoreClearedCategories(
          tx,
          snapshot.categoriesCleared ?? [],
        );
        await this.restoreClearedAccounts(tx, snapshot.accountsCleared ?? []);
        await this.restoreClearedMerchants(tx, snapshot.merchantsCleared ?? []);
        await afterReplay?.(tx, snapshot);
        await this.markRestored(tx, entry.id, now);
      });
    } catch (error) {
      const prismaError = error as { code?: string; meta?: unknown };
      if (prismaError.code === 'P2002') {
        throw new ConflictException({
          code: RESTORE_CONFLICT,
          message: RESTORE_CONFLICT_MESSAGE,
          details: { target: prismaError.meta ?? null },
        });
      }
      throw error;
    }
    return { count: 1, alreadyRestored: false };
  }

  private async applyUpdates(
    tx: Prisma.TransactionClient,
    updates: readonly UpdatedRow[],
  ): Promise<void> {
    for (const update of updates) {
      const delegate = tx[update.model] as unknown as {
        updateMany(args: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }): Promise<unknown>;
      };
      await delegate.updateMany({
        where: { id: update.id },
        data: update.values,
      });
    }
  }

  private async restoreClearedCategories(
    tx: Prisma.TransactionClient,
    cleared: readonly ClearedCategory[],
  ): Promise<void> {
    await relinkClearedRows(
      tx,
      cleared.map((link) => ({
        model: DELETION_MODEL.transaction,
        rowId: link.transactionId,
        targetId: link.categoryId,
      })),
      'categoryId',
    );
  }

  /**
   * Los movimientos y los patrones recurrentes que apuntaban al comercio
   * vuelven a apuntarle; mientras estuvo borrado conservaron su nombre.
   */
  private async restoreClearedMerchants(
    tx: Prisma.TransactionClient,
    cleared: readonly ClearedMerchant[],
  ): Promise<void> {
    await relinkClearedRows(
      tx,
      cleared.map((link) => ({
        model: link.model,
        rowId: link.rowId,
        targetId: link.merchantId,
      })),
      'merchantId',
    );
  }

  private async restoreClearedAccounts(
    tx: Prisma.TransactionClient,
    cleared: readonly ClearedAccountLink[],
  ): Promise<void> {
    await relinkClearedRows(
      tx,
      cleared.map((link) => ({
        model: link.model,
        rowId: link.rowId,
        targetId: link.accountId,
      })),
      'accountId',
    );
  }

  /**
   * Puts the stored rows back. The single cast here is the one place a delegate
   * is chosen by model name; every caller passes rows it wrote itself.
   *
   * Las filas se agrupan por rachas del mismo modelo: el orden del snapshot
   * pone al padre antes que al hijo y una racha lo conserva, así que una
   * restauración grande manda un `createMany` por modelo en vez de una
   * inserción por fila.
   */
  async replayRows(
    tx: Prisma.TransactionClient,
    rows: readonly DeletionRow[],
  ): Promise<void> {
    for (const run of rowsByModelRun(rows)) {
      const delegate = tx[run.model] as unknown as CreatableDelegate;
      await delegate.createMany({ data: run.values });
    }
  }
}

/** Filas consecutivas del mismo modelo, en lotes del tamaño máximo. */
function rowsByModelRun(rows: readonly DeletionRow[]): ModelRun[] {
  const runs: ModelRun[] = [];
  for (const row of rows) {
    const current = runs[runs.length - 1];
    if (
      current?.model === row.model &&
      current.values.length < RESTORE_BATCH_SIZE
    ) {
      current.values.push(row.values);
      continue;
    }
    runs.push({ model: row.model, values: [row.values] });
  }
  return runs;
}

/**
 * Vuelve a enlazar las filas que la cascada soltó: un `updateMany` por modelo y
 * destino con `id IN (...)`, no uno por fila.
 */
async function relinkClearedRows(
  tx: Prisma.TransactionClient,
  links: readonly ClearedRow[],
  field: 'accountId' | 'categoryId' | 'merchantId',
): Promise<void> {
  for (const group of groupClearedRows(links)) {
    const [first] = group;
    const delegate = tx[first.model] as unknown as {
      updateMany(args: {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      }): Promise<unknown>;
    };
    await delegate.updateMany({
      where: { id: { in: group.map((link) => link.rowId) }, [field]: null },
      data: { [field]: first.targetId },
    });
  }
}

/** Un grupo por modelo y destino: sus filas van en el mismo `updateMany`. */
function groupClearedRows(links: readonly ClearedRow[]): ClearedRow[][] {
  const groups = new Map<string, ClearedRow[]>();
  for (const link of links) {
    const key = `${link.model}\u0000${link.targetId}`;
    const group = groups.get(key);
    if (group) {
      group.push(link);
      continue;
    }
    groups.set(key, [link]);
  }
  return [...groups.values()];
}

function operationGroupIdFromSnapshot(
  snapshot: DeletionSnapshot,
): string | null {
  for (const row of snapshot.rows) {
    if (row.model !== DELETION_MODEL.transaction) {
      continue;
    }
    const group = row.values.transferGroupId;
    if (typeof group === 'string' && group) {
      return group;
    }
  }
  return null;
}

/** A grouped operation must be restored with every leg the delete took. */
function assertCompleteOperation(
  operationGroupId: string | null,
  snapshot: DeletionSnapshot,
): void {
  if (!operationGroupId) {
    return;
  }
  const legs = snapshot.rows.filter(
    (row) =>
      row.model === DELETION_MODEL.transaction &&
      row.values.transferGroupId === operationGroupId,
  );
  if (legs.length < 2) {
    throw new ConflictException({
      code: PARTIAL_OPERATION,
      message: PARTIAL_OPERATION_MESSAGE,
    });
  }
}
