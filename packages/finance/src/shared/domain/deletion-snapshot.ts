export const DELETION_ENTITY = {
  account: 'account',
  budget: 'budget',
  card: 'card',
  category: 'category',
  institution: 'institution',
  loan: 'loan',
  merchant: 'merchant',
  receivable: 'receivable',
  reconciliation: 'reconciliation',
  savingsGoal: 'savingsGoal',
  transaction: 'transaction',
} as const;

export type DeletionEntity =
  (typeof DELETION_ENTITY)[keyof typeof DELETION_ENTITY];

export const DELETION_MODEL = {
  account: 'FinAccount',
  budget: 'FinBudget',
  budgetAlert: 'FinBudgetAlert',
  card: 'FinCard',
  cardBalance: 'FinCardBalance',
  cardStatement: 'FinCardStatement',
  category: 'FinCategory',
  institution: 'FinInstitution',
  loan: 'FinLoan',
  loanInstallment: 'FinLoanInstallment',
  merchant: 'FinMerchant',
  merchantAlias: 'FinMerchantAlias',
  merchantDuplicateDismissal: 'FinMerchantDuplicateDismissal',
  receivable: 'FinReceivable',
  receivablePayment: 'FinReceivablePayment',
  reconciliation: 'FinReconciliation',
  reconciliationAdjustment: 'FinReconciliationAdjustment',
  recurringPattern: 'FinRecurringPattern',
  savingsGoal: 'FinSavingsGoal',
  savingsGoalContribution: 'FinSavingsGoalContribution',
  transaction: 'FinTransaction',
} as const;

export type DeletionModel =
  (typeof DELETION_MODEL)[keyof typeof DELETION_MODEL];

/** One row to put back, with the model it belongs to and its stored columns. */
export type DeletionRow = {
  model: DeletionModel;
  values: Record<string, unknown>;
};

/**
 * A movement as the journal stores it: plain JSON, so dates are strings and
 * decimals are strings or numbers.
 */
export type StoredMovement = {
  id: string;
  accountId: string | null;
  cardId: string | null;
  type: string;
  status: string;
  amount: string | number;
  ledgerAmount?: string | number | null;
  ledgerCurrency?: string | null;
  amountBaseCurrency?: string | number | null;
  currency: string;
  categoryId: string | null;
  transactionDate: string;
};

export type ClearedCategory = {
  transactionId: string;
  categoryId: string;
};

/** A row whose account link the database cleared when the account was deleted. */
export type ClearedAccountLink = {
  model: DeletionModel;
  rowId: string;
  accountId: string;
};

/** A row whose merchant link the database cleared when the merchant went. */
export type ClearedMerchant = {
  model: DeletionModel;
  rowId: string;
  merchantId: string;
};

/** A row the delete changed in place, with the values it had before. */
export type UpdatedRow = {
  model: DeletionModel;
  id: string;
  values: Record<string, unknown>;
};

export const ALREADY_RESTORED = 'ALREADY_RESTORED';
export const ALREADY_RESTORED_MESSAGE = 'Esto ya se restauró.';
export const RESTORE_CONFLICT = 'RESTORE_CONFLICT';
export const RESTORE_CONFLICT_MESSAGE =
  'No se puede restaurar: ya existe un registro con los mismos datos.';
export const PARTIAL_OPERATION = 'PARTIAL_OPERATION';
export const PARTIAL_OPERATION_MESSAGE =
  'Esta operación está incompleta. Restaura la operación completa.';
export const DELETION_TOO_LARGE = 'DELETION_TOO_LARGE';
/**
 * El mensaje no revela el tope ni el tamaño guardado: al cliente le basta
 * saber que se superó el límite y que no se borró nada (decisión de #675).
 */
export const DELETION_TOO_LARGE_MESSAGE =
  'Este borrado supera el límite de la papelera. No se eliminó nada.';
export const SNAPSHOT_INVALID = 'SNAPSHOT_INVALID';
export const SNAPSHOT_INVALID_MESSAGE =
  'No se puede restaurar: la entrada de la papelera no se entiende. Sus filas no coinciden con lo que el sistema sabe reponer.';

/**
 * Tope del snapshot que guarda la papelera: 20 MB (decisión de #675, corregida
 * en #708). Por encima, el borrado se rechaza antes de escribir, porque
 * serializar el producto entero dentro de la transacción y retenerlo 30 días
 * cuesta memoria y base sin límite. El cliente que confirma el borrado
 * definitivo usa `permanent` y no guarda snapshot.
 */
export const MAX_SNAPSHOT_BYTES = 20 * 1024 * 1024;

/** Cómo se pide un borrado: con papelera recuperable o definitivo. */
export type DeletionOptions = {
  /** El cliente confirmó que no quiere papelera: no se guarda snapshot. */
  permanent?: boolean;
};

/** What a restore attempt did: nothing missing, nothing already done. */
export type RestoreResult = {
  count: number;
  alreadyRestored: boolean;
};

/**
 * What a delete removed. `rows` goes back in order, parent before child,
 * `updates` puts back rows that were changed instead of removed, and the
 * cleared lists restore the links the database nulled on cascade.
 */
export type DeletionSnapshot = {
  rows: DeletionRow[];
  updates?: UpdatedRow[];
  ledgerReversed?: string[];
  categoriesCleared?: ClearedCategory[];
  accountsCleared?: ClearedAccountLink[];
  merchantsCleared?: ClearedMerchant[];
};

/**
 * Plain JSON copy of a row so it survives the journal round trip: decimals
 * become strings and dates become ISO strings, both valid on create.
 */
export function toDeletionValues(row: object): Record<string, unknown> {
  return JSON.parse(JSON.stringify(row)) as Record<string, unknown>;
}

/** The movements in a snapshot whose balance and budget effect was reversed. */
export function reversedMovements(
  snapshot: DeletionSnapshot,
): StoredMovement[] {
  const reversed = new Set(snapshot.ledgerReversed ?? []);
  return snapshot.rows
    .filter(
      (row) =>
        row.model === DELETION_MODEL.transaction &&
        reversed.has(String(row.values.id)),
    )
    .map((row) => row.values as unknown as StoredMovement);
}
