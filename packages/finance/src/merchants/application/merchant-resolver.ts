import type { FinTransactionTypeValue } from '../../shared/domain/transaction-status';
import { ConflictException } from '@nestjs/common';
import { Prisma } from '@personal-os/database';
import { categoryTypeForTransaction } from '../../shared/domain/category-type';
import {
  MAX_MERCHANT_ALIASES,
  aliasNormalizedKey,
} from '../domain/merchant-aliases';
import { matchCategoryByKeyword } from '../domain/merchant-category-keywords';
import {
  MERCHANT_CATEGORY_SOURCE,
  canLearnCategory,
  type MerchantCategorySource,
} from '../domain/merchant-category-source';
import {
  merchantKindForTransactionType,
  type MerchantKind,
} from '../domain/merchant-kind';
import type {
  MerchantEnrichmentContext,
  MerchantEnrichmentSuggestion,
  MerchantEnricher,
} from '../domain/merchant-enrichment';
import {
  merchantDisplayName,
  normalizeMerchant,
} from '../domain/normalize-merchant';
import type { MerchantsRepository } from '../infrastructure/merchants.repository';
import type { MerchantRow } from './merchant-view';

export type ResolvedMerchant = {
  id: string;
  name: string;
  normalizedKey: string;
  kind: MerchantKind;
  categoryId: string | null;
  categorySource: MerchantCategorySource | null;
};

/** What a movement knows about the merchant it is linking to. */
export type ResolveMerchantInput = {
  userId: string;
  rawName: string | null | undefined;
  /** Category of the movement, learned by the merchant. */
  categoryId?: string | null;
  transactionType?: FinTransactionTypeValue;
  context?: MerchantEnrichmentContext | null;
  /** False en caminos manuales: solo la importación de correo enriquece. */
  enrich?: boolean;
  sourceEmailMessageId?: string | null;
};

export type MerchantSuggestion = {
  merchantId: string;
  name: string;
  kind: MerchantKind;
  categoryId: string | null;
  categorySource: MerchantCategorySource | null;
};

type CategoryState = {
  categoryId: string | null;
  categorySource: MerchantCategorySource | null;
};

const MAX_MERCHANT_NAME_LENGTH = 120;
const MAX_ENRICHMENT_MERCHANTS = 200;

/**
 * La categoría recordada del comercio solo vale para un movimiento del mismo
 * tipo; una categoría de otro tipo se ignora sin borrarla del comercio.
 */
function categoryStateForTransaction({
  categoryId,
  categorySource,
  storedCategory,
  previousCategoryId,
  transactionType,
}: {
  categoryId: string | null;
  categorySource: MerchantCategorySource | null;
  storedCategory?: { type: string } | null;
  previousCategoryId?: string | null;
  transactionType?: FinTransactionTypeValue;
}): CategoryState {
  if (!categoryId) {
    return { categoryId: null, categorySource: null };
  }
  const sameStoredCategory =
    previousCategoryId === undefined || previousCategoryId === categoryId;
  if (transactionType && storedCategory && sameStoredCategory) {
    const expected = categoryTypeForTransaction(transactionType);
    if (!expected || storedCategory.type !== expected) {
      return { categoryId: null, categorySource: null };
    }
  }
  return { categoryId, categorySource };
}

/** Typed text is kept as written; bank descriptors get a clean display name. */
function visibleMerchantName(input: {
  displayName?: string | null;
  rawName: string | null | undefined;
  normalizedKey: string;
}): string {
  const typed = input.displayName?.replace(/\s+/g, ' ').trim();
  if (typed) {
    return typed.slice(0, MAX_MERCHANT_NAME_LENGTH);
  }
  return merchantDisplayName(input.rawName) ?? input.normalizedKey;
}

/** Recognizes merchants by key or alias, learns their category and suggests one. */
export class MerchantResolver {
  constructor(
    private readonly repo: MerchantsRepository,
    private readonly enricher?: MerchantEnricher,
  ) {}

  /** Resolves (creating when needed) the canonical merchant for raw text. */
  resolve(input: ResolveMerchantInput): Promise<ResolvedMerchant | null> {
    return this.resolveMerchant(input);
  }

  /** Resolves text the user typed, keeping its capitalisation as the name. */
  resolveTyped(input: ResolveMerchantInput): Promise<ResolvedMerchant | null> {
    return this.resolveMerchant({
      ...input,
      displayName: input.rawName,
      enrich: false,
    });
  }

  /** Best existing merchant for a typed name, to suggest its category. */
  async suggest(
    userId: string,
    rawName: string | null | undefined,
    kind?: MerchantKind,
  ): Promise<MerchantSuggestion | null> {
    const normalizedKey = normalizeMerchant(rawName);
    if (!normalizedKey) {
      return null;
    }
    const exact =
      (await this.repo.findMerchantByKey(userId, normalizedKey, kind)) ??
      (await this.repo.findMerchantByAliasKey(userId, normalizedKey, kind));
    const candidate =
      exact ??
      (await this.repo.findMerchantByKeyPrefix(userId, normalizedKey, kind));
    if (!candidate) {
      return null;
    }
    return {
      merchantId: candidate.id,
      name: candidate.name,
      kind: candidate.kind,
      categoryId: candidate.categoryId,
      categorySource: candidate.categorySource ?? null,
    };
  }

  /** A keyword guess only fills a merchant that has no category yet. */
  async guessCategory(
    userId: string,
    input: {
      name: string;
      transactionType?: FinTransactionTypeValue;
    },
  ): Promise<CategoryState> {
    const categoryType = input.transactionType
      ? categoryTypeForTransaction(input.transactionType)
      : 'EXPENSE';
    if (categoryType !== 'EXPENSE' && categoryType !== 'INCOME') {
      return { categoryId: null, categorySource: null };
    }
    const categories = await this.repo.listVisibleCategories(userId);
    const categoryId = matchCategoryByKeyword({
      merchantName: input.name,
      categories,
      categoryType,
    });
    if (!categoryId) {
      return { categoryId: null, categorySource: null };
    }
    return {
      categoryId,
      categorySource: MERCHANT_CATEGORY_SOURCE.KEYWORD,
    };
  }

  /**
   * Keeps the text that reached the merchant, without growing forever: a text
   * that already matches the name, the key or an alias adds nothing, and the
   * list stops at the maximum. A manual list replaces the whole thing, so it
   * always wins over the automatic one.
   */
  async appendAlias(
    userId: string,
    merchant: MerchantRow,
    rawName: string | null | undefined,
  ): Promise<void> {
    const normalizedKey = normalizeMerchant(rawName);
    if (!rawName || !normalizedKey) {
      return;
    }
    if (normalizedKey === merchant.normalizedKey) {
      return;
    }
    const known = merchant.aliases.some(
      (entry) => aliasNormalizedKey(entry.alias) === normalizedKey,
    );
    if (known || merchant.aliases.length >= MAX_MERCHANT_ALIASES) {
      return;
    }
    await this.repo.addAlias({
      userId,
      merchantId: merchant.id,
      alias: rawName,
      normalizedKey,
      kind: merchant.kind,
    });
  }

  /**
   * An alias cannot repeat another merchant's key or another merchant's alias:
   * a text must resolve to one merchant only.
   */
  async assertAliasesFree(input: {
    userId: string;
    aliases: readonly string[];
    kind: MerchantKind;
    ownId?: string;
  }): Promise<void> {
    const { userId, aliases, kind, ownId } = input;
    const keys = aliases.flatMap((alias) => {
      const key = aliasNormalizedKey(alias);
      return key ? [key] : [];
    });
    const [byKey, byAlias] = await Promise.all([
      this.repo.findMerchantByKeys(userId, keys, kind),
      this.repo.findMerchantByAliasKeys(userId, keys, kind),
    ]);
    const holder = [byKey, byAlias].find(
      (candidate) => candidate !== null && candidate.id !== ownId,
    );
    if (!holder) {
      return;
    }
    throw new ConflictException({
      message: 'Ya existe un comercio con ese nombre',
      existingMerchantId: holder.id,
    });
  }

  /** 409 with the merchant that already holds the key, so the web can open it. */
  async throwNameConflict(input: {
    error: unknown;
    userId: string;
    normalizedKey: string;
    kind: MerchantKind;
  }): Promise<never> {
    const { error, userId, normalizedKey, kind } = input;
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const existing = await this.repo.findMerchantByKey(
        userId,
        normalizedKey,
        kind,
      );
      throw new ConflictException({
        message: 'Ya existe un comercio con ese nombre',
        existingMerchantId: existing?.id ?? null,
      });
    }
    throw error;
  }

  /**
   * Finds or creates the merchant for a text, then keeps what the movement
   * teaches: the category it carries and the text it appeared with.
   */
  private async resolveMerchant({
    userId,
    rawName,
    categoryId,
    transactionType,
    displayName,
    context,
    enrich,
    sourceEmailMessageId,
  }: ResolveMerchantInput & {
    displayName?: string | null;
  }): Promise<ResolvedMerchant | null> {
    const normalizedKey = normalizeMerchant(rawName);
    if (!normalizedKey) {
      return null;
    }
    const kind = merchantKindForTransactionType(transactionType);
    const existing =
      (await this.repo.findMerchantByKey(userId, normalizedKey, kind)) ??
      (await this.repo.findMerchantByAliasKey(userId, normalizedKey, kind));
    if (existing) {
      await this.appendAlias(userId, existing, rawName);
      const learned = await this.learnCategory(userId, existing, categoryId);
      const category = categoryStateForTransaction({
        categoryId: learned.categoryId,
        categorySource: learned.categorySource,
        storedCategory: existing.category,
        previousCategoryId: existing.categoryId,
        transactionType,
      });
      return this.toResolved({
        ...existing,
        ...learned,
        ...category,
      });
    }
    const enrichment =
      enrich === false
        ? null
        : await this.enrichNewMerchant({
            userId,
            rawName: rawName ?? '',
            transactionType,
            kind,
            context,
            sourceEmailMessageId,
          });
    const aliasTarget = await this.resolveEnrichmentAlias({
      userId,
      kind,
      enrichment,
      rawName,
      categoryId,
      transactionType,
    });
    if (aliasTarget) {
      return aliasTarget;
    }
    return this.createResolvedMerchant({
      userId,
      rawName,
      normalizedKey,
      kind,
      categoryId,
      transactionType,
      displayName,
      enrichment,
    });
  }

  private async createResolvedMerchant({
    userId,
    rawName,
    normalizedKey,
    kind,
    categoryId,
    transactionType,
    displayName,
    enrichment,
  }: {
    userId: string;
    rawName: string | null | undefined;
    normalizedKey: string;
    kind: MerchantKind;
    categoryId?: string | null;
    transactionType?: FinTransactionTypeValue;
    displayName?: string | null;
    enrichment: MerchantEnrichmentSuggestion | null;
  }): Promise<ResolvedMerchant> {
    const name = visibleMerchantName({
      displayName,
      rawName,
      normalizedKey,
    });
    const initialCategory = await this.initialCategoryFor({
      userId,
      categoryId,
      enrichment,
      name,
      transactionType,
    });
    try {
      const created = await this.repo.createMerchant(userId, {
        name: enrichment?.name ?? name,
        normalizedKey,
        kind,
        aliases: rawName ? [rawName] : [],
        ...initialCategory,
      });
      return this.toResolved(created);
    } catch (error) {
      return this.reuseOrThrow(error, {
        userId,
        normalizedKey,
        kind,
        categoryId: categoryId ?? enrichment?.categoryId,
        transactionType,
      });
    }
  }

  private async initialCategoryFor({
    userId,
    categoryId,
    enrichment,
    name,
    transactionType,
  }: {
    userId: string;
    categoryId?: string | null;
    enrichment: MerchantEnrichmentSuggestion | null;
    name: string;
    transactionType?: FinTransactionTypeValue;
  }): Promise<CategoryState> {
    if (categoryId) {
      return {
        categoryId,
        categorySource: MERCHANT_CATEGORY_SOURCE.LEARNED,
      };
    }
    if (enrichment?.categoryId) {
      return {
        categoryId: enrichment.categoryId,
        categorySource: MERCHANT_CATEGORY_SOURCE.LEARNED,
      };
    }
    return this.guessCategory(userId, { name, transactionType });
  }

  private async enrichNewMerchant({
    userId,
    rawName,
    transactionType,
    kind,
    context,
    sourceEmailMessageId,
  }: {
    userId: string;
    rawName: string;
    transactionType?: FinTransactionTypeValue;
    kind: MerchantKind;
    context?: MerchantEnrichmentContext | null;
    sourceEmailMessageId?: string | null;
  }): Promise<MerchantEnrichmentSuggestion | null> {
    if (!this.enricher) {
      return null;
    }
    const [categories, merchants] = await Promise.all([
      this.repo.listVisibleCategories(userId),
      this.repo.listMerchantComparables(userId, kind),
    ]);
    const existingMerchants = [...merchants]
      .sort((left, right) => left.name.localeCompare(right.name))
      .slice(0, MAX_ENRICHMENT_MERCHANTS)
      .map((merchant) => ({ id: merchant.id, name: merchant.name }));
    return this.enricher.enrich({
      userId,
      rawName,
      transactionType,
      context,
      categories: categories.map((category) => ({
        id: category.id,
        name: category.name,
        type: category.type,
      })),
      existingMerchants,
      sourceEmailMessageId,
    });
  }

  private async resolveEnrichmentAlias({
    userId,
    kind,
    enrichment,
    rawName,
    categoryId,
    transactionType,
  }: {
    userId: string;
    kind: MerchantKind;
    enrichment: MerchantEnrichmentSuggestion | null;
    rawName: string | null | undefined;
    categoryId?: string | null;
    transactionType?: FinTransactionTypeValue;
  }): Promise<ResolvedMerchant | null> {
    if (!enrichment?.aliasOfMerchantId) {
      return null;
    }
    const target = await this.repo.findMerchantById(
      userId,
      enrichment.aliasOfMerchantId,
    );
    if (
      !target ||
      target.kind !== kind ||
      target.aliases.length >= MAX_MERCHANT_ALIASES
    ) {
      return null;
    }
    await this.appendAlias(userId, target, rawName);
    const learned = await this.learnCategory(
      userId,
      target,
      categoryId ?? enrichment.categoryId,
    );
    const category = categoryStateForTransaction({
      categoryId: learned.categoryId,
      categorySource: learned.categorySource,
      storedCategory: target.category,
      previousCategoryId: target.categoryId,
      transactionType,
    });
    return this.toResolved({ ...target, ...learned, ...category });
  }

  /**
   * The category a movement brought. It fills an empty merchant and replaces a
   * keyword guess; a manual one, or one already learned, stays as it is.
   */
  private async learnCategory(
    userId: string,
    merchant: MerchantRow,
    categoryId: string | null | undefined,
  ): Promise<CategoryState> {
    const state: CategoryState = {
      categoryId: merchant.categoryId,
      categorySource: merchant.categorySource ?? null,
    };
    if (!categoryId || !canLearnCategory(state)) {
      return state;
    }
    await this.repo.updateMerchant(userId, merchant.id, {
      categoryId,
      categorySource: MERCHANT_CATEGORY_SOURCE.LEARNED,
    });
    return {
      categoryId,
      categorySource: MERCHANT_CATEGORY_SOURCE.LEARNED,
    };
  }

  /**
   * Two requests may create the same merchant at once: the second one reuses
   * the row the first one wrote instead of failing the movement.
   */
  private async reuseOrThrow(
    error: unknown,
    input: {
      userId: string;
      normalizedKey: string;
      kind: MerchantKind;
      categoryId?: string | null;
      transactionType?: FinTransactionTypeValue;
    },
  ): Promise<ResolvedMerchant> {
    if (!(
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    )) {
      throw error;
    }
    const existing = await this.repo.findMerchantByKey(
      input.userId,
      input.normalizedKey,
      input.kind,
    );
    if (!existing) {
      throw error;
    }
    const learned = await this.learnCategory(
      input.userId,
      existing,
      input.categoryId,
    );
    const category = categoryStateForTransaction({
      categoryId: learned.categoryId,
      categorySource: learned.categorySource,
      storedCategory: existing.category,
      previousCategoryId: existing.categoryId,
      transactionType: input.transactionType,
    });
    return this.toResolved({ ...existing, ...learned, ...category });
  }

  private toResolved(row: {
    id: string;
    name: string;
    normalizedKey: string;
    kind: MerchantKind;
    categoryId: string | null;
    categorySource?: MerchantCategorySource | null;
  }): ResolvedMerchant {
    return {
      id: row.id,
      name: row.name,
      normalizedKey: row.normalizedKey,
      kind: row.kind,
      categoryId: row.categoryId,
      categorySource: row.categorySource ?? null,
    };
  }
}
