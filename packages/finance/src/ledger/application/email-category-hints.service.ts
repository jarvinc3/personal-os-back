import { Injectable } from '@nestjs/common';
import type {
  EmailCategoryHintOption,
  EmailCategoryHintsPort,
} from '@personal-os/contracts';
import { PrismaService } from '@personal-os/database';

/**
 * Categorías visibles del usuario: las del sistema más las propias. El
 * clasificador de correo solo puede sugerir una de esta lista, nunca inventar
 * una categoría nueva.
 */
@Injectable()
export class FinanceEmailCategoryHints implements EmailCategoryHintsPort {
  constructor(private readonly prisma: PrismaService) {}

  async readEmailCategoryHints(
    userId: string,
  ): Promise<readonly EmailCategoryHintOption[]> {
    const categories = await this.prisma.finCategory.findMany({
      where: { OR: [{ userId }, { isSystem: true }] },
      select: { name: true, type: true },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
    return categories.map((category) => ({
      name: category.name,
      type: category.type,
    }));
  }
}
