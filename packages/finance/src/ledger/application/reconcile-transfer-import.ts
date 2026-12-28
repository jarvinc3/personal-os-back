import { DAY_MS } from '@personal-os/contracts';

export const TRANSFER_IMPORT_REFERENCE_WINDOW_MS = 7 * DAY_MS;
export const TRANSFER_IMPORT_SIMILAR_WINDOW_MS = 3 * DAY_MS;

export type ImportedTransferOperation = {
  transferGroupId: string;
  sourceTransactionId: string;
  fromAccountId: string;
  toAccountId: string;
  externalReference: string | null;
  amount: number;
  currency: string;
  transactionDate: Date;
};

export type IncomingImportedTransfer = {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  currency: string;
  transactionDate: Date;
  bankReference: string | null;
};

export type ImportedTransferDecision =
  | { kind: 'new' }
  | {
      kind: 'duplicate';
      transactionId: string;
      transferGroupId: string;
      matchedBy: 'REFERENCE' | 'SIMILAR';
    }
  | {
      kind: 'review';
      reason:
        'TRANSFER_REFERENCE_CONFLICT' | 'TRANSFER_FUND_DUPLICATE_AMBIGUOUS';
      candidateTransactionIds: string[];
    };

export type ImportedTransferOutcome =
  | {
      kind: 'created';
      transferGroupId: string;
      sourceTransactionId: string;
      destinationTransactionId: string;
    }
  | {
      kind: 'duplicate';
      transferGroupId: string;
      sourceTransactionId: string;
    }
  | {
      kind: 'review';
      reason:
        'TRANSFER_REFERENCE_CONFLICT' | 'TRANSFER_FUND_DUPLICATE_AMBIGUOUS';
      candidateTransactionIds: string[];
    }
  | { kind: 'not_written' };

function withinWindow(left: Date, right: Date, windowMs: number): boolean {
  return Math.abs(left.getTime() - right.getTime()) <= windowMs;
}

function isSameOperation(
  incoming: IncomingImportedTransfer,
  existing: ImportedTransferOperation,
): boolean {
  return (
    existing.fromAccountId === incoming.fromAccountId &&
    existing.toAccountId === incoming.toAccountId &&
    existing.amount === incoming.amount &&
    existing.currency === incoming.currency
  );
}

function duplicateOf(
  existing: ImportedTransferOperation,
  matchedBy: 'REFERENCE' | 'SIMILAR',
): ImportedTransferDecision {
  return {
    kind: 'duplicate',
    transactionId: existing.sourceTransactionId,
    transferGroupId: existing.transferGroupId,
    matchedBy,
  };
}

/**
 * Deduplica dos correos del mismo movimiento de fondo. La referencia manda;
 * sin referencia, cuentas, monto, moneda y una fecha cercana deciden. Varios
 * candidatos o una referencia con otra operación van a revisión.
 */
export function reconcileTransferImport({
  incoming,
  existing,
}: {
  incoming: IncomingImportedTransfer;
  existing: readonly ImportedTransferOperation[];
}): ImportedTransferDecision {
  const referenceMatches = incoming.bankReference
    ? existing.filter(
        (operation) => operation.externalReference === incoming.bankReference,
      )
    : [];
  if (referenceMatches.length > 0) {
    const exact = referenceMatches.filter(
      (operation) =>
        isSameOperation(incoming, operation) &&
        withinWindow(
          incoming.transactionDate,
          operation.transactionDate,
          TRANSFER_IMPORT_REFERENCE_WINDOW_MS,
        ),
    );
    if (exact.length === 1) {
      return duplicateOf(exact[0], 'REFERENCE');
    }
    if (exact.length > 1) {
      return {
        kind: 'review',
        reason: 'TRANSFER_FUND_DUPLICATE_AMBIGUOUS',
        candidateTransactionIds: exact.map(
          (operation) => operation.sourceTransactionId,
        ),
      };
    }
    return {
      kind: 'review',
      reason: 'TRANSFER_REFERENCE_CONFLICT',
      candidateTransactionIds: referenceMatches.map(
        (operation) => operation.sourceTransactionId,
      ),
    };
  }

  const similar = existing.filter(
    (operation) =>
      isSameOperation(incoming, operation) &&
      withinWindow(
        incoming.transactionDate,
        operation.transactionDate,
        TRANSFER_IMPORT_SIMILAR_WINDOW_MS,
      ),
  );
  if (similar.length === 1) {
    return duplicateOf(similar[0], 'SIMILAR');
  }
  if (similar.length > 1) {
    return {
      kind: 'review',
      reason: 'TRANSFER_FUND_DUPLICATE_AMBIGUOUS',
      candidateTransactionIds: similar.map(
        (operation) => operation.sourceTransactionId,
      ),
    };
  }
  return { kind: 'new' };
}
