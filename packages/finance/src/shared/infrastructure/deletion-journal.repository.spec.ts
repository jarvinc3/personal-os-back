import { UnprocessableEntityException } from '@nestjs/common';
import { DeletionJournalRepository } from './deletion-journal.repository';
import type { DeletionSnapshot } from '../domain/deletion-snapshot';
import {
  DELETION_MODEL,
  DELETION_TOO_LARGE,
  SNAPSHOT_INVALID,
} from '../domain/deletion-snapshot';

const now = new Date('2026-10-12T12:00:00.000Z');
const MEGABYTE = 1024 * 1024;

/** Un snapshot con el peso pedido, para el tope del diario. */
function snapshotOfBytes(bytes: number): DeletionSnapshot {
  return {
    rows: [
      {
        model: DELETION_MODEL.transaction,
        values: { id: 'tx-1', note: 'x'.repeat(bytes) },
      },
    ],
  };
}

function snapshotWithLegs(legs: number): DeletionSnapshot {
  return {
    rows: Array.from({ length: legs }, (_, index) => ({
      model: 'FinTransaction' as const,
      values: {
        id: `tx-${index}`,
        transferGroupId: 'grp-1',
        amount: '10.00',
      },
    })),
    ledgerReversed: ['tx-0', 'tx-1'].slice(0, legs),
  };
}

function build(overrides: {
  findFirst?: jest.Mock;
  transaction?: jest.Mock;
  deleteMany?: jest.Mock;
}) {
  const finDeletionJournal = {
    create: jest.fn().mockResolvedValue({ id: 'j1' }),
    findFirst: overrides.findFirst ?? jest.fn().mockResolvedValue(null),
    deleteMany:
      overrides.deleteMany ?? jest.fn().mockResolvedValue({ count: 0 }),
  };
  const prisma = {
    finDeletionJournal,
    $transaction:
      overrides.transaction ??
      jest.fn().mockImplementation((run: (tx: unknown) => unknown) =>
        Promise.resolve(
          run({
            finDeletionJournal: {
              create: jest.fn(),
              updateMany: jest.fn(),
            },
          }),
        ),
      ),
  };
  return { repo: new DeletionJournalRepository(prisma as never), prisma };
}

describe('DeletionJournalRepository', () => {
  it('records the operation group, the snapshot size and the expiry', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'j1' });
    const { repo } = build({});
    const snapshot = snapshotWithLegs(2);

    await repo.record({ finDeletionJournal: { create } } as never, {
      userId: 'user-1',
      entityType: 'transaction',
      entityId: 'grp-1',
      snapshot,
    });

    const createdEntry = create.mock.calls[0][0].data;
    expect(createdEntry.operationGroupId).toBe('grp-1');
    expect(createdEntry.sizeBytes).toBe(
      Buffer.byteLength(JSON.stringify(snapshot), 'utf8'),
    );
    expect(createdEntry.expiresAt.getTime()).toBeGreaterThan(now.getTime());
  });

  it('guarda un snapshot de 15 MB en la papelera', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'j1' });
    const { repo } = build({});

    await repo.record({ finDeletionJournal: { create } } as never, {
      userId: 'user-1',
      entityType: 'transaction',
      entityId: 'tx-1',
      snapshot: snapshotOfBytes(15 * MEGABYTE),
    });

    expect(create).toHaveBeenCalledTimes(1);
  });

  it('rechaza con 422 y un cuerpo sin cifras el snapshot de 21 MB', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'j1' });
    const { repo } = build({});

    const rejected = await repo
      .record({ finDeletionJournal: { create } } as never, {
        userId: 'user-1',
        entityType: 'transaction',
        entityId: 'tx-1',
        snapshot: snapshotOfBytes(21 * MEGABYTE),
      })
      .catch((error: unknown) => error);

    expect(rejected).toBeInstanceOf(UnprocessableEntityException);
    expect((rejected as UnprocessableEntityException).getStatus()).toBe(422);
    expect((rejected as UnprocessableEntityException).getResponse()).toEqual({
      code: DELETION_TOO_LARGE,
      message:
        'Este borrado supera el límite de la papelera. No se eliminó nada.',
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('reports an already-restored entry instead of a missing one', async () => {
    const findFirst = jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'j1' });
    const { repo } = build({ findFirst });

    const restoreOutcome = await repo.restore(
      'user-1',
      'transaction',
      'tx-1',
      now,
    );

    expect(restoreOutcome).toEqual({ count: 0, alreadyRestored: true });
  });

  it('maps a unique-key clash on replay to RESTORE_CONFLICT', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 'j1',
      operationGroupId: 'grp-1',
      snapshot: snapshotWithLegs(2),
    });
    const transaction = jest
      .fn()
      .mockRejectedValue({ code: 'P2002', meta: { target: ['name'] } });
    const { repo } = build({ findFirst, transaction });

    await expect(
      repo.restore('user-1', 'institution', 'inst-1', now),
    ).rejects.toMatchObject({ response: { code: 'RESTORE_CONFLICT' } });
  });

  it('refuses to restore one leg of a grouped operation', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 'j1',
      operationGroupId: 'grp-1',
      snapshot: snapshotWithLegs(1),
    });
    const { repo, prisma } = build({ findFirst });

    await expect(
      repo.restore('user-1', 'transaction', 'tx-0', now),
    ).rejects.toMatchObject({ response: { code: 'PARTIAL_OPERATION' } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('responde un conflicto tipado y no escribe con un modelo desconocido', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 'j1',
      operationGroupId: null,
      snapshot: {
        rows: [{ model: 'FinRemoved', values: { id: 'row-1' } }],
      },
    });
    const { repo, prisma } = build({ findFirst });

    await expect(
      repo.restore({
        userId: 'user-1',
        entityType: 'institution',
        entityId: 'institution-1',
        now,
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        code: SNAPSHOT_INVALID,
        message: expect.stringContaining('no se entiende'),
        details: { fields: ['rows.0.model'] },
      },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('deja pendiente la entrada cuando la fila perdió su id', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 'j1',
      operationGroupId: null,
      snapshot: {
        rows: [{ model: DELETION_MODEL.transaction, values: { amount: '1' } }],
      },
    });
    const { repo, prisma } = build({ findFirst });

    await expect(
      repo.restore({
        userId: 'user-1',
        entityType: 'transaction',
        entityId: 'tx-1',
        now,
      }),
    ).rejects.toMatchObject({ response: { code: SNAPSHOT_INVALID } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('restaura la fila y vuelve a enlazar lo que apuntaba al comercio', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 'j1',
      operationGroupId: null,
      snapshot: {
        rows: [
          {
            model: DELETION_MODEL.merchant,
            values: { id: 'merchant-1', name: 'Supermercado Nacional' },
          },
        ],
        merchantsCleared: [
          {
            model: DELETION_MODEL.transaction,
            rowId: 'tx-1',
            merchantId: 'merchant-1',
          },
          {
            model: DELETION_MODEL.recurringPattern,
            rowId: 'pattern-1',
            merchantId: 'merchant-1',
          },
        ],
      },
    });
    const create = jest.fn().mockResolvedValue({ count: 1 });
    const updateTransaction = jest.fn().mockResolvedValue({ count: 1 });
    const updatePattern = jest.fn().mockResolvedValue({ count: 1 });
    const transaction = jest
      .fn()
      .mockImplementation((run: (tx: unknown) => unknown) =>
        Promise.resolve(
          run({
            // Prisma expone el modelo con la inicial en mayúscula y en minúscula.
            FinMerchant: { createMany: create },
            finMerchant: { createMany: create },
            FinTransaction: { updateMany: updateTransaction },
            finTransaction: { updateMany: updateTransaction },
            FinRecurringPattern: { updateMany: updatePattern },
            finRecurringPattern: { updateMany: updatePattern },
            finDeletionJournal: { updateMany: jest.fn() },
          }),
        ),
      );
    const { repo } = build({ findFirst, transaction });

    const outcome = await repo.restore({
      userId: 'user-1',
      entityType: 'merchant',
      entityId: 'merchant-1',
      now,
    });

    expect(outcome).toEqual({ count: 1, alreadyRestored: false });
    expect(create).toHaveBeenCalledWith({
      data: [{ id: 'merchant-1', name: 'Supermercado Nacional' }],
    });
    expect(updateTransaction).toHaveBeenCalledWith({
      where: { id: { in: ['tx-1'] }, merchantId: null },
      data: { merchantId: 'merchant-1' },
    });
    expect(updatePattern).toHaveBeenCalledWith({
      where: { id: { in: ['pattern-1'] }, merchantId: null },
      data: { merchantId: 'merchant-1' },
    });
  });

  it('vuelve a enlazar las metas sin cuenta al restaurar la cuenta', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 'j1',
      operationGroupId: null,
      snapshot: {
        rows: [
          {
            model: DELETION_MODEL.account,
            values: { id: 'account-1', name: 'Ahorro' },
          },
        ],
        accountsCleared: [
          {
            model: DELETION_MODEL.savingsGoal,
            rowId: 'goal-1',
            accountId: 'account-1',
          },
          {
            model: DELETION_MODEL.savingsGoal,
            rowId: 'goal-2',
            accountId: 'account-1',
          },
        ],
      },
    });
    const createAccount = jest.fn().mockResolvedValue({ count: 1 });
    const updateGoal = jest.fn().mockResolvedValue({ count: 2 });
    const transaction = jest
      .fn()
      .mockImplementation((run: (tx: unknown) => unknown) =>
        Promise.resolve(
          run({
            FinAccount: { createMany: createAccount },
            finAccount: { createMany: createAccount },
            FinSavingsGoal: { updateMany: updateGoal },
            finSavingsGoal: { updateMany: updateGoal },
            finDeletionJournal: { updateMany: jest.fn() },
          }),
        ),
      );
    const { repo } = build({ findFirst, transaction });

    const outcome = await repo.restore({
      userId: 'user-1',
      entityType: 'account',
      entityId: 'account-1',
      now,
    });

    expect(outcome).toEqual({ count: 1, alreadyRestored: false });
    expect(updateGoal).toHaveBeenCalledWith({
      where: { id: { in: ['goal-1', 'goal-2'] }, accountId: null },
      data: { accountId: 'account-1' },
    });
  });

  it('reinserta quinientas filas del mismo modelo en un solo lote', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 'j1',
      operationGroupId: null,
      snapshot: {
        rows: Array.from({ length: 500 }, (_, index) => ({
          model: DELETION_MODEL.transaction as const,
          values: { id: `tx-${index}` },
        })),
      },
    });
    const createMany = jest.fn().mockResolvedValue({ count: 500 });
    const transaction = jest
      .fn()
      .mockImplementation((run: (tx: unknown) => unknown) =>
        Promise.resolve(
          run({
            FinTransaction: { createMany },
            finDeletionJournal: { updateMany: jest.fn() },
          }),
        ),
      );
    const { repo } = build({ findFirst, transaction });

    await repo.restore({
      userId: 'user-1',
      entityType: 'account',
      entityId: 'account-1',
      now,
    });

    expect(createMany).toHaveBeenCalledTimes(1);
    const [batch] = createMany.mock.calls[0] as [{ data: unknown[] }];
    expect(batch.data).toHaveLength(500);
  });

  it('conserva el orden entre modelos al agrupar en lotes', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 'j1',
      operationGroupId: null,
      snapshot: {
        rows: [
          { model: DELETION_MODEL.account, values: { id: 'account-1' } },
          { model: DELETION_MODEL.card, values: { id: 'card-1' } },
          { model: DELETION_MODEL.account, values: { id: 'account-2' } },
        ],
      },
    });
    const batchOrder: string[] = [];
    const delegate = (model: string) => ({
      createMany: jest.fn(() => {
        batchOrder.push(model);
        return Promise.resolve({ count: 1 });
      }),
    });
    const transaction = jest
      .fn()
      .mockImplementation((run: (tx: unknown) => unknown) =>
        Promise.resolve(
          run({
            FinAccount: delegate(DELETION_MODEL.account),
            FinCard: delegate(DELETION_MODEL.card),
            finDeletionJournal: { updateMany: jest.fn() },
          }),
        ),
      );
    const { repo } = build({ findFirst, transaction });

    await repo.restore({
      userId: 'user-1',
      entityType: 'institution',
      entityId: 'institution-1',
      now,
    });

    expect(batchOrder).toEqual([
      DELETION_MODEL.account,
      DELETION_MODEL.card,
      DELETION_MODEL.account,
    ]);
  });

  it('purges only the entries past their expiry', async () => {
    const deleteMany = jest.fn().mockResolvedValue({ count: 2 });
    const { repo } = build({ deleteMany });

    const purgeResult = await repo.purgeExpired(now);

    expect(purgeResult).toEqual({ count: 2 });
    expect(deleteMany).toHaveBeenCalledWith({
      where: { expiresAt: { lte: now } },
    });
  });
});
