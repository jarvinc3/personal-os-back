import { Injectable } from '@nestjs/common';
import { CatalogService } from '../../catalog/application/catalog.service';
import { DeleteTransactionUseCase } from '../../ledger/application/delete-transaction.use-case';
import { RestoreTransactionUseCase } from '../../ledger/application/restore-transaction.use-case';
import { MerchantsService } from '../../merchants/application/merchants.service';
import { PlanningService } from '../../planning/application/planning.service';
import { ReconciliationsService } from '../../reconciliation/application/reconciliations.service';
import {
  DELETION_ENTITY,
  type DeletionEntity,
} from '../domain/deletion-snapshot';

/** La referencia de una entidad que se borra a la papelera. */
type DeletedEntityRef = { kind: DeletionEntity; id: string };

/** Una entidad de Finanzas que se borra a la papelera y se restaura de ella. */
type EntityLifecycle = {
  delete(userId: string, id: string): Promise<unknown>;
  restore(userId: string, id: string, now: Date): Promise<unknown>;
};

/**
 * Un solo punto para el `DELETE` y su `POST .../restore`, por tipo de entidad.
 * La capacidad del agente no inventa reglas: llama a las mismas operaciones que
 * la ruta REST, con sus validaciones y su cascada.
 */
@Injectable()
export class DeletionLifecycleService {
  private readonly lifecycle: Record<DeletionEntity, EntityLifecycle>;

  constructor(
    catalog: CatalogService,
    planning: PlanningService,
    reconciliations: ReconciliationsService,
    merchants: MerchantsService,
    deleteTransaction: DeleteTransactionUseCase,
    restoreTransaction: RestoreTransactionUseCase,
  ) {
    this.lifecycle = {
      [DELETION_ENTITY.account]: {
        delete: (userId, id) => catalog.deleteAccount(userId, id),
        restore: (userId, id, now) => catalog.restoreAccount(userId, id, now),
      },
      [DELETION_ENTITY.card]: {
        delete: (userId, id) => catalog.deleteCard(userId, id),
        restore: (userId, id, now) => catalog.restoreCard(userId, id, now),
      },
      [DELETION_ENTITY.institution]: {
        delete: (userId, id) => catalog.deleteInstitution(userId, id),
        restore: (userId, id, now) =>
          catalog.restoreInstitution(userId, id, now),
      },
      [DELETION_ENTITY.category]: {
        delete: (userId, id) => catalog.deleteCategory(userId, id),
        restore: (userId, id, now) => catalog.restoreCategory(userId, id, now),
      },
      [DELETION_ENTITY.loan]: {
        delete: (userId, id) => planning.deleteLoan(userId, id),
        restore: (userId, id, now) => planning.restoreLoan(userId, id, now),
      },
      [DELETION_ENTITY.budget]: {
        delete: (userId, id) => planning.deleteBudget(userId, id),
        restore: (userId, id, now) => planning.restoreBudget(userId, id, now),
      },
      [DELETION_ENTITY.savingsGoal]: {
        delete: (userId, id) => planning.deleteSavingsGoal(userId, id),
        restore: (userId, id, now) =>
          planning.restoreSavingsGoal(userId, id, now),
      },
      [DELETION_ENTITY.merchant]: {
        delete: (userId, id) => merchants.delete(userId, id),
        restore: (userId, id, now) => merchants.restore(userId, id, now),
      },
      [DELETION_ENTITY.receivable]: {
        delete: (userId, id) => planning.deleteReceivable(userId, id),
        restore: (userId, id, now) =>
          planning.restoreReceivable(userId, id, now),
      },
      [DELETION_ENTITY.reconciliation]: {
        delete: (userId, id) => reconciliations.remove(userId, id),
        restore: (userId, id) => reconciliations.restore(userId, id),
      },
      [DELETION_ENTITY.transaction]: {
        delete: (userId, id) => deleteTransaction.execute(userId, id),
        restore: (userId, id, now) =>
          restoreTransaction.execute(userId, id, now),
      },
    };
  }

  delete(ref: DeletedEntityRef & { userId: string }): Promise<unknown> {
    return this.handlerFor(ref.kind).delete(ref.userId, ref.id);
  }

  restore(
    ref: DeletedEntityRef & { userId: string; now: Date },
  ): Promise<unknown> {
    return this.handlerFor(ref.kind).restore(ref.userId, ref.id, ref.now);
  }

  private handlerFor(kind: DeletionEntity): EntityLifecycle {
    return this.lifecycle[kind];
  }
}
