import { Injectable } from '@nestjs/common';
import { PrismaService } from '@personal-os/database';

@Injectable()
export class CatalogInstitutionCatalogRepository {
  constructor(private readonly prisma: PrismaService) {}

  listEntries() {
    return this.prisma.finInstitutionCatalog.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }
}
