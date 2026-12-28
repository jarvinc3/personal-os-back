import { Injectable } from '@nestjs/common';
import {
  findInstitutionCatalogByText as matchCatalogByText,
  type InstitutionCatalogEntry,
} from '@personal-os/contracts';
import { toInstitutionCatalogEntry } from '../domain/institution-catalog';
import { CatalogInstitutionCatalogRepository } from '../infrastructure/catalog-institution-catalog.repository';

@Injectable()
export class CatalogInstitutionCatalogService {
  constructor(private readonly repo: CatalogInstitutionCatalogRepository) {}

  async listInstitutionCatalog(): Promise<InstitutionCatalogEntry[]> {
    const rows = await this.repo.listEntries();
    return rows.map(toInstitutionCatalogEntry);
  }

  async findInstitutionCatalogByText(
    text: string,
  ): Promise<InstitutionCatalogEntry[]> {
    const entries = await this.listInstitutionCatalog();
    return matchCatalogByText(entries, text);
  }
}
