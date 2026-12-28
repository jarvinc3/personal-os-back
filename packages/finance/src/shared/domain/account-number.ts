import { CASH_ACCOUNT_TYPE } from './cash';

export const ACCOUNT_NUMBER_MIN_DIGITS = 4;
export const ACCOUNT_NUMBER_MAX_DIGITS = 34;
export const INVESTMENT_ACCOUNT_TYPE = 'INVESTMENT';
export const DIGITAL_WALLET_INSTITUTION_TYPE = 'digital_wallet';

export function digitsOnly(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '');
}

export function normalizeAccountNumber(
  value: string | null | undefined,
): string | null {
  const digits = digitsOnly(value);
  return digits.length ? digits : null;
}

export function isBankAccountType(type: string): boolean {
  return type !== 'CASH';
}

/**
 * Investment accounts and digital wallets work without an account number.
 * Checking and savings keep requiring one in banks (including neobanks such as
 * Qik) and credit unions.
 */
export function isAccountNumberRequired({
  accountType,
  institutionType,
}: {
  accountType: string;
  institutionType: string;
}): boolean {
  if (accountType === CASH_ACCOUNT_TYPE) {
    return false;
  }
  if (accountType === INVESTMENT_ACCOUNT_TYPE) {
    return false;
  }
  return institutionType !== DIGITAL_WALLET_INSTITUTION_TYPE;
}
