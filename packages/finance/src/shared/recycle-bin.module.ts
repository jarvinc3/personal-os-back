import { Module } from '@nestjs/common';
import { LogosModule } from '@personal-os/logos';
import { FinanceCatalogModule } from '../catalog/catalog.module';
import { FinanceLedgerModule } from '../ledger/ledger.module';
import { FinanceMerchantsModule } from '../merchants/merchants.module';
import { FinancePlanningModule } from '../planning/planning.module';
import { FinanceReconciliationModule } from '../reconciliation/reconciliation.module';
import { DeletionImpactService } from './application/deletion-impact.service';
import { DeletionLifecycleService } from './application/deletion-lifecycle.service';
import { RecycleBinService } from './application/recycle-bin.service';
import { DeletionJournalModule } from './deletion-journal.module';
import { RecycleBinRepository } from './infrastructure/recycle-bin.repository';
import { RecycleBinController } from './presentation/recycle-bin.controller';

/**
 * La papelera: lo que está borrado, lo que un borrado se llevaría y las mismas
 * operaciones de borrar y restaurar que usan las rutas REST.
 */
@Module({
  imports: [
    DeletionJournalModule,
    LogosModule,
    FinanceCatalogModule,
    FinanceLedgerModule,
    FinanceMerchantsModule,
    FinancePlanningModule,
    FinanceReconciliationModule,
  ],
  controllers: [RecycleBinController],
  providers: [
    RecycleBinRepository,
    RecycleBinService,
    DeletionImpactService,
    DeletionLifecycleService,
  ],
  exports: [RecycleBinService, DeletionImpactService, DeletionLifecycleService],
})
export class FinanceRecycleBinModule {}
