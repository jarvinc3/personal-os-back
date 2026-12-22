import type { FinTransactionTypeValue } from '../../shared/domain/transaction-status';

/**
 * Distinguishes an expense merchant from an income origin. Both share the
 * same FinMerchant entity but resolve within their own kind.
 */
export const MERCHANT_KIND = {
  MERCHANT: 'MERCHANT',
  ORIGIN: 'ORIGIN',
} as const;

export type MerchantKind = (typeof MERCHANT_KIND)[keyof typeof MERCHANT_KIND];

export const MERCHANT_KIND_LABEL = {
  [MERCHANT_KIND.MERCHANT]: 'Comercio',
  [MERCHANT_KIND.ORIGIN]: 'Origen',
} satisfies Record<MerchantKind, string>;

const INCOME_TRANSACTION_TYPE: FinTransactionTypeValue = 'CREDIT';

/** CREDIT movements use an origin; every other movement uses a merchant. */
export function merchantKindForTransactionType(
  transactionType?: FinTransactionTypeValue | null,
): MerchantKind {
  if (transactionType === INCOME_TRANSACTION_TYPE) {
    return MERCHANT_KIND.ORIGIN;
  }
  return MERCHANT_KIND.MERCHANT;
}

/** Category type a kind uses for its keyword guess. */
export function transactionTypeForMerchantKind(
  kind: MerchantKind,
): FinTransactionTypeValue {
  if (kind === MERCHANT_KIND.ORIGIN) {
    return 'CREDIT';
  }
  return 'DEBIT';
}
