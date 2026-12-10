import { Module } from '@nestjs/common';
import { LogosModule } from '@personal-os/logos';
import { DeletionJournalModule } from '../shared/deletion-journal.module';
import { FinanceOwnershipModule } from '../shared/finance-ownership.module';
import { MerchantsService } from './application/merchants.service';
import { MerchantsRepository } from './infrastructure/merchants.repository';
import { MerchantsController } from './presentation/merchants.controller';

@Module({
  imports: [FinanceOwnershipModule, LogosModule, DeletionJournalModule],
  controllers: [MerchantsController],
  providers: [MerchantsRepository, MerchantsService],
  exports: [MerchantsService, MerchantsRepository],
})
export class FinanceMerchantsModule {}
