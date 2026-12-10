import { CatalogService } from '../../catalog/application/catalog.service';
import { DeleteTransactionUseCase } from '../../ledger/application/delete-transaction.use-case';
import { RestoreTransactionUseCase } from '../../ledger/application/restore-transaction.use-case';
import { MerchantsService } from '../../merchants/application/merchants.service';
import { PlanningService } from '../../planning/application/planning.service';
import { ReconciliationsService } from '../../reconciliation/application/reconciliations.service';
import { DELETION_ENTITY } from '../domain/deletion-snapshot';
import { DeletionLifecycleService } from './deletion-lifecycle.service';

const USER_ID = 'user-1';
const NOW = new Date('2026-12-09T12:00:00.000Z');
const ENTITY_ID = '11111111-1111-4111-8111-111111111111';

function createService() {
  const catalog = {
    deleteAccount: jest.fn().mockResolvedValue({ success: true }),
    restoreAccount: jest.fn().mockResolvedValue({ success: true }),
    deleteCard: jest.fn().mockResolvedValue({ success: true }),
    restoreCard: jest.fn().mockResolvedValue({ success: true }),
    deleteInstitution: jest.fn().mockResolvedValue({ success: true }),
    restoreInstitution: jest.fn().mockResolvedValue({ success: true }),
    deleteCategory: jest.fn().mockResolvedValue({ success: true }),
    restoreCategory: jest.fn().mockResolvedValue({ success: true }),
  };
  const planning = {
    deleteLoan: jest.fn().mockResolvedValue({ success: true }),
    restoreLoan: jest.fn().mockResolvedValue({ success: true }),
    deleteBudget: jest.fn().mockResolvedValue({ success: true }),
    restoreBudget: jest.fn().mockResolvedValue({ success: true }),
    deleteSavingsGoal: jest.fn().mockResolvedValue({ success: true }),
    restoreSavingsGoal: jest.fn().mockResolvedValue({ success: true }),
    deleteReceivable: jest.fn().mockResolvedValue({ success: true }),
    restoreReceivable: jest.fn().mockResolvedValue({ success: true }),
  };
  const reconciliations = {
    remove: jest.fn().mockResolvedValue({ success: true }),
    restore: jest.fn().mockResolvedValue({ success: true }),
  };
  const merchants = {
    delete: jest.fn().mockResolvedValue({ success: true }),
    restore: jest.fn().mockResolvedValue({ success: true }),
  };
  const deleteTransaction = {
    execute: jest.fn().mockResolvedValue({ success: true }),
  };
  const restoreTransaction = {
    execute: jest.fn().mockResolvedValue({ success: true }),
  };
  const service = new DeletionLifecycleService(
    catalog as unknown as CatalogService,
    planning as unknown as PlanningService,
    reconciliations as unknown as ReconciliationsService,
    merchants as unknown as MerchantsService,
    deleteTransaction as unknown as DeleteTransactionUseCase,
    restoreTransaction as unknown as RestoreTransactionUseCase,
  );
  return {
    service,
    catalog,
    planning,
    reconciliations,
    merchants,
    deleteTransaction,
    restoreTransaction,
  };
}

describe('DeletionLifecycleService', () => {
  it('borra y restaura cada tipo con la operación de su dominio', async () => {
    const { service, catalog, planning, reconciliations, deleteTransaction } =
      createService();

    await service.delete({
      userId: USER_ID,
      kind: DELETION_ENTITY.account,
      id: ENTITY_ID,
    });
    await service.delete({
      userId: USER_ID,
      kind: DELETION_ENTITY.budget,
      id: ENTITY_ID,
    });
    await service.delete({
      userId: USER_ID,
      kind: DELETION_ENTITY.reconciliation,
      id: ENTITY_ID,
    });
    await service.delete({
      userId: USER_ID,
      kind: DELETION_ENTITY.transaction,
      id: ENTITY_ID,
    });

    expect(catalog.deleteAccount).toHaveBeenCalledWith(USER_ID, ENTITY_ID);
    expect(planning.deleteBudget).toHaveBeenCalledWith(USER_ID, ENTITY_ID);
    expect(reconciliations.remove).toHaveBeenCalledWith(USER_ID, ENTITY_ID);
    expect(deleteTransaction.execute).toHaveBeenCalledWith(USER_ID, ENTITY_ID);
    await service.restore({
      userId: USER_ID,
      kind: DELETION_ENTITY.category,
      id: ENTITY_ID,
      now: NOW,
    });

    expect(catalog.restoreCategory).toHaveBeenCalledWith(
      USER_ID,
      ENTITY_ID,
      NOW,
    );
  });

  it('manda un comercio a la papelera y lo trae de vuelta', async () => {
    const { service, merchants } = createService();

    await service.delete({
      userId: USER_ID,
      kind: DELETION_ENTITY.merchant,
      id: ENTITY_ID,
    });
    await service.restore({
      userId: USER_ID,
      kind: DELETION_ENTITY.merchant,
      id: ENTITY_ID,
      now: NOW,
    });

    expect(merchants.delete).toHaveBeenCalledWith(USER_ID, ENTITY_ID);
    expect(merchants.restore).toHaveBeenCalledWith(USER_ID, ENTITY_ID, NOW);
  });

  it('restaura una conciliación sin la fecha que no usa', async () => {
    const { service, reconciliations } = createService();

    await service.restore({
      userId: USER_ID,
      kind: DELETION_ENTITY.reconciliation,
      id: ENTITY_ID,
      now: NOW,
    });

    expect(reconciliations.restore).toHaveBeenCalledWith(USER_ID, ENTITY_ID);
  });
});
