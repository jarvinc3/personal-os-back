import type { Prisma, PrismaService } from '@personal-os/database';
import { scalarNumber } from '../../shared/domain/money';
import {
  TRANSFER_IMPORT_REFERENCE_WINDOW_MS,
  type ImportedTransferOperation,
} from '../application/reconcile-transfer-import';

/** Lecturas y bloqueo de las transferencias importadas de correo. */
export class TransferImportOperations {
  constructor(private readonly prisma: PrismaService) {}

  async lock(userId: string, tx: Prisma.TransactionClient): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`transfer_import:${userId}`}))`;
  }

  async loadOperations(
    tx: Pick<PrismaService, 'finTransaction'>,
    userId: string,
    transactionDate: Date,
  ): Promise<ImportedTransferOperation[]> {
    const sources = await tx.finTransaction.findMany({
      where: {
        userId,
        type: 'DEBIT',
        legRole: 'SOURCE',
        transferGroupId: { not: null },
        status: { in: ['PENDING', 'CONFIRMED'] },
        transactionDate: {
          gte: new Date(
            transactionDate.getTime() - TRANSFER_IMPORT_REFERENCE_WINDOW_MS,
          ),
          lte: new Date(
            transactionDate.getTime() + TRANSFER_IMPORT_REFERENCE_WINDOW_MS,
          ),
        },
      },
      select: {
        id: true,
        transferGroupId: true,
        accountId: true,
        externalReference: true,
        amount: true,
        currency: true,
        transactionDate: true,
      },
    });
    const groupIds = sources.flatMap(({ transferGroupId }) =>
      transferGroupId ? [transferGroupId] : [],
    );
    if (!groupIds.length) {
      return [];
    }
    const destinations = await tx.finTransaction.findMany({
      where: {
        userId,
        type: 'CREDIT',
        legRole: 'DESTINATION',
        transferGroupId: { in: groupIds },
      },
      select: { transferGroupId: true, accountId: true },
    });
    const accountByGroup = new Map(
      destinations.flatMap(({ transferGroupId, accountId }) =>
        transferGroupId && accountId
          ? [[transferGroupId, accountId] as const]
          : [],
      ),
    );
    return sources.flatMap((source) => {
      const toAccountId = source.transferGroupId
        ? accountByGroup.get(source.transferGroupId)
        : undefined;
      if (!source.accountId || !source.transferGroupId || !toAccountId) {
        return [];
      }
      return [
        {
          transferGroupId: source.transferGroupId,
          sourceTransactionId: source.id,
          fromAccountId: source.accountId,
          toAccountId,
          externalReference: source.externalReference,
          amount: scalarNumber(source.amount),
          currency: source.currency,
          transactionDate: source.transactionDate,
        },
      ];
    });
  }
}
