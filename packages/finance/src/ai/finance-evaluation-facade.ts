import type { FinanceFacade } from '../finance.facade';
import type { MerchantMergeImpact } from '../merchants/application/merchants.service';
import type { DeletionImpact } from '../shared/domain/deletion-impact';
import type {
  PendingDeletion,
  RecycleBinView,
} from '../shared/domain/recycle-bin';

type TransactionView = Awaited<ReturnType<FinanceFacade['getTransaction']>>;
type SubscriptionView = Awaited<ReturnType<FinanceFacade['getSubscription']>>;
type ReceivableView = Awaited<ReturnType<FinanceFacade['getReceivable']>>;
type StatementImportView = Awaited<
  ReturnType<FinanceFacade['getStatementImport']>
>;
type ReconciliationPreview = Awaited<
  ReturnType<FinanceFacade['previewReconciliation']>
>;

/**
 * Los datos que la evaluación nocturna le da a la vista previa de las acciones
 * del lote 5. Son las lecturas de la fachada, con los ids del escenario: la
 * evaluación nunca toca la base ni aplica la acción.
 */
export type FinanceEvaluationPreviewData = {
  deletions: Readonly<Record<string, DeletionImpact>>;
  transactions: Readonly<Record<string, TransactionView>>;
  recycleBin: RecycleBinView;
  merchantMerges: Readonly<Record<string, MerchantMergeImpact>>;
  subscriptions: Readonly<Record<string, SubscriptionView>>;
  receivables: Readonly<Record<string, ReceivableView>>;
  statementImports: Readonly<Record<string, StatementImportView>>;
  reconciliationPreviews: Readonly<Record<string, ReconciliationPreview>>;
};

/** La clave de una fusión: el comercio que desaparece y el que queda. */
export function merchantMergeKey({
  sourceId,
  targetId,
}: {
  sourceId: string;
  targetId: string;
}): string {
  return `${sourceId}:${targetId}`;
}

function required<T>({
  values,
  key,
  label,
}: {
  values: Readonly<Record<string, T>>;
  key: string;
  label: string;
}): T {
  const value = values[key];
  if (!value) {
    throw new Error(`El escenario de evaluación no tiene ${label}: ${key}`);
  }
  return value;
}

/**
 * Fachada de Finanzas para la evaluación: responde solo lo que la vista previa
 * del lote 5 lee, con los datos del escenario. Cualquier otra llamada falla, así
 * que una capacidad nueva que lea algo distinto se nota al agregarla.
 */
export function createFinanceEvaluationFacade(
  data: FinanceEvaluationPreviewData,
): FinanceFacade {
  const facade = {
    describeDeletion: (_userId: string, ref: { id: string }) =>
      Promise.resolve(data.deletions[ref.id] ?? null),
    getTransaction: (_userId: string, id: string) =>
      Promise.resolve(
        required({
          values: data.transactions,
          key: id,
          label: 'ese movimiento',
        }),
      ),
    getRecycleBin: () => Promise.resolve(data.recycleBin),
    merchantMergeImpact: (
      _userId: string,
      sourceId: string,
      targetId: string,
    ) =>
      Promise.resolve(
        data.merchantMerges[merchantMergeKey({ sourceId, targetId })] ?? null,
      ),
    getSubscription: (_userId: string, id: string) =>
      Promise.resolve(
        required({
          values: data.subscriptions,
          key: id,
          label: 'esa suscripción',
        }),
      ),
    getReceivable: (_userId: string, id: string) =>
      Promise.resolve(
        required({ values: data.receivables, key: id, label: 'ese cobro' }),
      ),
    getStatementImport: (_userId: string, id: string) =>
      Promise.resolve(
        required({
          values: data.statementImports,
          key: id,
          label: 'esa importación',
        }),
      ),
    previewReconciliation: (_userId: string, query: { cardId?: string }) =>
      Promise.resolve(
        required({
          values: data.reconciliationPreviews,
          key: query.cardId ?? '',
          label: 'esa conciliación',
        }),
      ),
    pendingDeletions: (
      _userId: string,
      refs: readonly { kind: string; id: string }[],
    ) =>
      Promise.resolve(
        pendingDeletionsIn({ refs, recycleBin: data.recycleBin }),
      ),
  };
  // La evaluación solo usa estas lecturas; el resto de la fachada no se ejecuta
  // porque ninguna escritura se aplica.
  return facade as unknown as FinanceFacade;
}

/** Las entradas pendientes de la papelera, para las comprobaciones de deshacer. */
function pendingDeletionsIn({
  refs,
  recycleBin,
}: {
  refs: readonly { kind: string; id: string }[];
  recycleBin: RecycleBinView;
}): ReadonlyMap<string, PendingDeletion> {
  const pending = new Map<string, PendingDeletion>();
  for (const ref of refs) {
    const entry = recycleBin.items.find(
      (item) => item.id === ref.id && item.type === ref.kind,
    );
    if (entry) {
      pending.set(`${ref.kind}:${ref.id}`, {
        type: entry.type,
        id: entry.id,
        deletedAt: entry.deletedAt,
        sizeBytes: entry.sizeBytes,
      });
    }
  }
  return pending;
}
