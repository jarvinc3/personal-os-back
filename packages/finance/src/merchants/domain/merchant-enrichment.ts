import type { FinTransactionTypeValue } from '../../shared/domain/transaction-status';
import {
  categoryTypeForTransaction,
  normalizeCategoryLabel,
} from '../../shared/domain/category-type';

export const MIN_MERCHANT_ENRICHMENT_CONFIDENCE = 0.7;
export const MAX_MERCHANT_ENRICHMENT_NAME_LENGTH = 120;

export type VisibleCategory = {
  readonly id: string;
  readonly name: string;
  readonly type: string;
};

export type ExistingMerchantOption = {
  readonly id: string;
  readonly name: string;
};

export type MerchantEnrichmentContext = {
  readonly emailSubject?: string | null;
  readonly description?: string | null;
  readonly semanticType?: string | null;
  readonly movementClass?: string | null;
  readonly amount?: number | null;
  readonly currency?: string | null;
  readonly bankStatusNormalized?: string | null;
};

export type MerchantEnrichmentSuggestion = {
  readonly name: string | null;
  readonly categoryId: string | null;
  readonly aliasOfMerchantId: string | null;
};

export type MerchantEnrichmentRequest = {
  readonly userId: string;
  readonly rawName: string;
  readonly transactionType?: FinTransactionTypeValue;
  readonly context?: MerchantEnrichmentContext | null;
  readonly categories: readonly VisibleCategory[];
  readonly existingMerchants: readonly ExistingMerchantOption[];
  readonly sourceEmailMessageId?: string | null;
};

export type MerchantEnrichmentModelOutput = {
  readonly name?: string | null;
  readonly categoryName?: string | null;
  readonly aliasOfMerchantId?: string | null;
  readonly confidence?: number;
};

/** Lo implementa el enriquecedor con IA; el resolvedor tolera que devuelva null. */
export interface MerchantEnricher {
  enrich(
    input: MerchantEnrichmentRequest,
  ): Promise<MerchantEnrichmentSuggestion | null>;
}

function cleanMerchantName(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const cleaned = value.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return null;
  }
  return cleaned.slice(0, MAX_MERCHANT_ENRICHMENT_NAME_LENGTH);
}

function matchVisibleCategory({
  categories,
  categoryName,
  transactionType,
}: {
  categories: readonly VisibleCategory[];
  categoryName: string | null | undefined;
  transactionType?: FinTransactionTypeValue;
}): VisibleCategory | null {
  if (typeof categoryName !== 'string' || !categoryName.trim()) {
    return null;
  }
  const expectedType = transactionType
    ? categoryTypeForTransaction(transactionType)
    : null;
  if (!expectedType) {
    return null;
  }
  const needle = normalizeCategoryLabel(categoryName);
  return (
    categories.find(
      (category) =>
        category.type === expectedType &&
        normalizeCategoryLabel(category.name) === needle,
    ) ?? null
  );
}

/**
 * Convierte la salida del modelo en una sugerencia utilizable: solo acepta
 * categorías visibles del tipo correcto, comercios existentes de la lista y
 * descarta todo cuando la confianza no alcanza.
 */
export function resolveMerchantEnrichmentSuggestion({
  output,
  categories,
  existingMerchants,
  transactionType,
}: {
  output: MerchantEnrichmentModelOutput;
  categories: readonly VisibleCategory[];
  existingMerchants: readonly ExistingMerchantOption[];
  transactionType?: FinTransactionTypeValue;
}): MerchantEnrichmentSuggestion | null {
  if ((output.confidence ?? 0) < MIN_MERCHANT_ENRICHMENT_CONFIDENCE) {
    return null;
  }
  const name = cleanMerchantName(output.name);
  const category = matchVisibleCategory({
    categories,
    categoryName: output.categoryName,
    transactionType,
  });
  const aliasTarget = output.aliasOfMerchantId
    ? (existingMerchants.find(
        (merchant) => merchant.id === output.aliasOfMerchantId,
      ) ?? null)
    : null;
  if (!name && !category && !aliasTarget) {
    return null;
  }
  return {
    name,
    categoryId: category?.id ?? null,
    aliasOfMerchantId: aliasTarget?.id ?? null,
  };
}
