import type { FinTransactionTypeValue } from './transaction-status';
export const FIN_CATEGORY_TYPES = ['EXPENSE', 'INCOME', 'TRANSFER'] as const;
export type FinCategoryTypeValue = (typeof FIN_CATEGORY_TYPES)[number];

export type CategoryResolveSource = 'hint' | 'merchant' | 'merchant_history';

export type CategoryResolveResult = {
  categoryId: string | null;
  source: CategoryResolveSource | null;
};

export function categoryTypeForTransaction(
  type: FinTransactionTypeValue,
): FinCategoryTypeValue | null {
  if (type === 'DEBIT') {
    return 'EXPENSE';
  }
  if (type === 'CREDIT') {
    return 'INCOME';
  }
  return null;
}

/** Lowercase, strip accents, collapse whitespace. */
export function normalizeCategoryLabel(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function matchCategoryByHint(
  categories: Array<{ id: string; name: string; type: string }>,
  hint: string | null | undefined,
  transactionType: FinTransactionTypeValue,
): string | null {
  if (!hint) {
    return null;
  }
  const expected = categoryTypeForTransaction(transactionType);
  if (!expected) {
    return null;
  }
  const needle = normalizeCategoryLabel(hint);
  if (!needle) {
    return null;
  }

  const typed = categories.filter((c) => c.type === expected);
  const exact = typed.find((c) => normalizeCategoryLabel(c.name) === needle);
  if (exact) {
    return exact.id;
  }

  const partial = typed.filter((c) => {
    const name = normalizeCategoryLabel(c.name);
    return name.includes(needle) || needle.includes(name);
  });
  return partial.length === 1 ? partial[0].id : null;
}

/**
 * Resolve category for an email import: existing merchant memory first, then
 * the LLM hint, then the history of the same raw text. The merchant/alias
 * category is layer 1 and wins over a new AI suggestion.
 */
export async function resolveCategoryIdForImport(params: {
  categories: Array<{ id: string; name: string; type: string }>;
  hint: string | null | undefined;
  transactionType: FinTransactionTypeValue;
  merchant: string | null | undefined;
  findMerchantCategoryId: (merchant: string) => Promise<string | null>;
  findCategoryIdByMerchant: (merchant: string) => Promise<string | null>;
}): Promise<CategoryResolveResult> {
  const merchant = params.merchant?.trim();
  const expected = categoryTypeForTransaction(params.transactionType);
  if (!expected) {
    return { categoryId: null, source: null };
  }

  if (merchant) {
    const fromMerchant = await params.findMerchantCategoryId(merchant);
    const merchantAllowed =
      fromMerchant !== null &&
      params.categories.some(
        (c) => c.id === fromMerchant && c.type === expected,
      );
    if (merchantAllowed) {
      return { categoryId: fromMerchant, source: 'merchant' };
    }
  }

  const fromHint = matchCategoryByHint(
    params.categories,
    params.hint,
    params.transactionType,
  );
  if (fromHint) {
    return { categoryId: fromHint, source: 'hint' };
  }

  if (!merchant) {
    return { categoryId: null, source: null };
  }

  const fromHistory = await params.findCategoryIdByMerchant(merchant);
  if (!fromHistory) {
    return { categoryId: null, source: null };
  }

  const allowed = params.categories.some(
    (c) => c.id === fromHistory && c.type === expected,
  );
  if (!allowed) {
    return { categoryId: null, source: null };
  }

  return { categoryId: fromHistory, source: 'merchant_history' };
}
