import { Inject, Injectable, Optional } from '@nestjs/common';
import { LogoService, type LogoUploadFile } from '@personal-os/logos';
import { UsersService } from '@personal-os/users';
import {
  INFERENCE_COMPLETION,
  type InferenceCompletionPort,
} from '@personal-os/contracts';
import { FinanceOwnershipService } from '../../shared/application/finance-ownership.service';
import type { DeletionOptions } from '../../shared/domain/deletion-snapshot';
import { MERCHANT_CATEGORY_SOURCE } from '../domain/merchant-category-source';
import type { MerchantKind } from '../domain/merchant-kind';
import {
  MerchantAiEnricher,
  type MerchantEmailHolderIdentity,
} from '../infrastructure/merchant-ai-enricher';
import { MerchantsRepository } from '../infrastructure/merchants.repository';
import type { CreateMerchantDto } from '../presentation/dto/create-merchant.dto';
import type { ListMerchantsQueryDto } from '../presentation/dto/list-merchants-query.dto';
import type { UpdateMerchantDto } from '../presentation/dto/update-merchant.dto';
import { MerchantDirectory } from './merchant-directory';
import { MerchantDuplicates } from './merchant-duplicates';
import { MerchantLogos } from './merchant-logos';
import {
  MerchantResolver,
  type MerchantSuggestion,
  type ResolveMerchantInput,
  type ResolvedMerchant,
} from './merchant-resolver';
import { MerchantWrites } from './merchant-writes';
import type {
  MerchantDuplicateView,
  MerchantPageView,
  MerchantView,
} from './merchant-view';

export type { ResolveMerchantInput, ResolvedMerchant };

/** Lo que la fusión de dos comercios mueve, sin aplicarla. */
export type MerchantMergeImpact = {
  sourceId: string;
  sourceName: string;
  targetId: string;
  targetName: string;
  movements: number;
};

async function readMerchantHolderIdentity(
  users: UsersService,
  userId: string,
): Promise<MerchantEmailHolderIdentity> {
  const user = await users.findById(userId);
  return {
    holderNames: user.fullName ? [user.fullName] : [],
    holderEmails: user.email ? [user.email] : [],
  };
}

@Injectable()
export class MerchantsService {
  private readonly duplicateFinder: MerchantDuplicates;
  private readonly directory: MerchantDirectory;
  private readonly resolver: MerchantResolver;
  private readonly logoAssets: MerchantLogos;
  private readonly writes: MerchantWrites;

  constructor(
    private readonly repo: MerchantsRepository,
    private readonly ownership: FinanceOwnershipService,
    private readonly logos: LogoService,
    @Optional()
    @Inject(INFERENCE_COMPLETION)
    inference?: InferenceCompletionPort,
    @Optional()
    users?: UsersService,
  ) {
    this.duplicateFinder = new MerchantDuplicates(this.repo);
    this.directory = new MerchantDirectory({
      repo: this.repo,
      logos: this.logos,
      duplicates: this.duplicateFinder,
    });
    this.resolver = new MerchantResolver(
      this.repo,
      inference
        ? new MerchantAiEnricher(
            inference,
            undefined,
            users
              ? (userId) => readMerchantHolderIdentity(users, userId)
              : undefined,
          )
        : undefined,
    );
    this.logoAssets = new MerchantLogos({
      repo: this.repo,
      logos: this.logos,
      directory: this.directory,
    });
    this.writes = new MerchantWrites({
      repo: this.repo,
      ownership: this.ownership,
      resolver: this.resolver,
      logos: this.logoAssets,
      directory: this.directory,
    });
  }

  list(
    userId: string,
    query: ListMerchantsQueryDto,
    now = new Date(),
  ): Promise<MerchantPageView> {
    return this.directory.list(userId, query, now);
  }

  get(userId: string, id: string, now = new Date()): Promise<MerchantView> {
    return this.directory.get(userId, id, now);
  }

  /** Merchants with the same shape as `get`, in batch and without throwing. */
  lookupMerchants(
    userId: string,
    ids: readonly string[],
    now = new Date(),
  ): Promise<Map<string, MerchantView>> {
    return this.directory.lookupMerchants(userId, ids, now);
  }

  duplicates(
    userId: string,
    id: string,
    now = new Date(),
  ): Promise<MerchantDuplicateView[]> {
    return this.duplicateFinder.list(userId, id, now);
  }

  dismissDuplicate(
    userId: string,
    id: string,
    otherId: string,
  ): Promise<{ dismissed: boolean }> {
    return this.duplicateFinder.dismiss(userId, id, otherId);
  }

  undoDismissDuplicate(
    userId: string,
    id: string,
    otherId: string,
  ): Promise<{ dismissed: boolean }> {
    return this.duplicateFinder.undoDismiss(userId, id, otherId);
  }

  /** Los pares «no es duplicado» por comercio, para comprobar un deshacer. */
  dismissedPairsByMerchant(userId: string): Promise<Map<string, Set<string>>> {
    return this.duplicateFinder.dismissedByMerchant(userId);
  }

  create(
    userId: string,
    dto: CreateMerchantDto,
    now = new Date(),
  ): Promise<MerchantView> {
    return this.writes.create(userId, dto, now);
  }

  update(
    userId: string,
    id: string,
    dto: UpdateMerchantDto,
  ): Promise<MerchantView> {
    return this.writes.update(userId, id, dto);
  }

  merge(userId: string, id: string, targetId: string): Promise<MerchantView> {
    return this.writes.merge(userId, id, targetId);
  }

  /** Borra el comercio: se va a la papelera con sus alias y sus movimientos. */
  delete(
    userId: string,
    id: string,
    options: DeletionOptions = {},
  ): Promise<{ success: boolean }> {
    return this.writes.delete(userId, id, options);
  }

  restore(
    userId: string,
    id: string,
    now = new Date(),
  ): Promise<{ success: boolean }> {
    return this.writes.restore(userId, id, now);
  }

  /**
   * Lo que la fusión movería: los dos comercios y cuántos movimientos pasan al
   * que queda. Es la misma lectura al proponer y al confirmar.
   */
  async mergeImpact(
    userId: string,
    sourceId: string,
    targetId: string,
  ): Promise<MerchantMergeImpact | null> {
    const [source, target, movements] = await Promise.all([
      this.repo.findMerchantById(userId, sourceId),
      this.repo.findMerchantById(userId, targetId),
      this.repo.countTransactions(userId, sourceId),
    ]);
    if (!source || !target) {
      return null;
    }
    return {
      sourceId,
      sourceName: source.name,
      targetId,
      targetName: target.name,
      movements,
    };
  }

  uploadLogo(
    userId: string,
    id: string,
    file: LogoUploadFile | undefined,
  ): Promise<MerchantView> {
    return this.logoAssets.upload({ userId, id, file });
  }

  /** Removes the own upload, so the brand logo can show again. */
  deleteLogo(
    userId: string,
    id: string,
    now = new Date(),
  ): Promise<MerchantView> {
    return this.logoAssets.delete({ userId, id, now });
  }

  /** Resolves (creating when needed) the canonical merchant for raw text. */
  resolve(input: ResolveMerchantInput): Promise<ResolvedMerchant | null> {
    return this.resolver.resolve(input);
  }

  /** Resolves text the user typed, keeping its capitalisation as the name. */
  resolveTyped(input: ResolveMerchantInput): Promise<ResolvedMerchant | null> {
    return this.resolver.resolveTyped(input);
  }

  /** Best existing merchant for a typed name, to suggest its category. */
  suggest(
    userId: string,
    rawName: string | null | undefined,
    kind?: MerchantKind,
  ): Promise<MerchantSuggestion | null> {
    return this.resolver.suggest(userId, rawName, kind);
  }

  /** Un movimiento editado por la persona confirma la categoría del comercio. */
  async confirmManualCategory({
    userId,
    merchantId,
    categoryId,
  }: {
    userId: string;
    merchantId: string;
    categoryId: string;
  }): Promise<void> {
    await this.repo.updateMerchant(userId, merchantId, {
      categoryId,
      categorySource: MERCHANT_CATEGORY_SOURCE.MANUAL,
    });
  }
}
