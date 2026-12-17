import { Global, Module } from '@nestjs/common';
import {
  EMAIL_CATEGORY_HINTS,
  EMAIL_PRODUCT_HINTS,
} from '@personal-os/contracts';
import {
  FinanceEmailCategoryHints,
  FinanceEmailProductHints,
  FinanceModule,
} from '@personal-os/finance';

/**
 * Intelligence clasifica correos BHD y necesita los últimos 4 de los productos
 * propios y las categorías visibles para decidir clase y categoría. El dueño
 * de esos datos es Finance, así que este módulo compone los puertos y los deja
 * disponibles.
 */
@Global()
@Module({
  imports: [FinanceModule],
  providers: [
    { provide: EMAIL_PRODUCT_HINTS, useExisting: FinanceEmailProductHints },
    { provide: EMAIL_CATEGORY_HINTS, useExisting: FinanceEmailCategoryHints },
  ],
  exports: [EMAIL_PRODUCT_HINTS, EMAIL_CATEGORY_HINTS],
})
export class EmailProductHintsModule {}
