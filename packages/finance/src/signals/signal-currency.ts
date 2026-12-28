import { accountMatchesHint } from '../ledger/application/resolve-ledger-target-from-hints';
import { isBankAccountType } from '../shared/domain/account-number';
import type { SignalCandidate } from './signal-import-payload';

export type OriginCurrencyAccount = {
  accountNumberLast4: string | null;
  currency: string;
  type?: string | null;
};

/**
 * Regla general de moneda: si el correo no trae moneda y la cuenta origen se
 * identificó por sus últimos cuatro, hereda la moneda de esa cuenta.
 */
export function inheritCurrencyFromAccountHint({
  candidate,
  accounts,
}: {
  candidate: SignalCandidate;
  accounts: readonly OriginCurrencyAccount[];
}): SignalCandidate {
  if (candidate.currency || !candidate.accountNumberLast4) {
    return candidate;
  }
  const matches = accounts.filter(
    (account) =>
      (account.type == null || isBankAccountType(account.type)) &&
      accountMatchesHint(
        account.accountNumberLast4,
        candidate.accountNumberLast4 ?? null,
      ),
  );
  if (matches.length !== 1) {
    return candidate;
  }
  return { ...candidate, currency: matches[0].currency };
}
