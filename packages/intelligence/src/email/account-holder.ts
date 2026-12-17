import { HOLDER_PLACEHOLDER } from '@personal-os/contracts';
import {
  validateEmailClassification,
  type EmailClassification,
} from './email-classification.util';

/** Titles banks put in front of a person's name. */
const HONORIFICS = new Set([
  'SR',
  'SRA',
  'SRTA',
  'DR',
  'DRA',
  'LIC',
  'ING',
  'DON',
  'DONA',
]);

/**
 * Name words that can identify the holder. Accents, punctuation, titles and
 * one-letter initials do not distinguish two people in a bank notice.
 */
function nameTokens(rawName: string | null | undefined): string[] {
  if (!rawName) {
    return [];
  }
  return rawName
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 1 && !HONORIFICS.has(token));
}

function containsAllTokens(
  longer: readonly string[],
  shorter: readonly string[],
): boolean {
  return shorter.every((token) => longer.includes(token));
}

/**
 * Bank notices may add a title, a middle initial or an extra surname. A single
 * word only matches itself, and the first name must match, so another person's
 * name is never taken for the holder.
 */
function isSamePerson(
  left: readonly string[],
  right: readonly string[],
): boolean {
  if (!left.length || !right.length) {
    return false;
  }
  if (left.length === 1 || right.length === 1) {
    return left.length === right.length && left[0] === right[0];
  }
  const [shorter, longer] =
    left.length <= right.length ? [left, right] : [right, left];
  return shorter[0] === longer[0] && containsAllTokens(longer, shorter);
}

/** Whether a name written in a bank notice belongs to the account holder. */
export function isAccountHolderName(
  rawName: string | null | undefined,
  holderNames: readonly string[],
): boolean {
  if (rawName?.toUpperCase().includes(HOLDER_PLACEHOLDER)) {
    return true;
  }
  const candidate = nameTokens(rawName);
  if (!candidate.length) {
    return false;
  }
  return holderNames.some((holderName) =>
    isSamePerson(candidate, nameTokens(holderName)),
  );
}

/**
 * The holder is a party of the notice, never a merchant. Removing the name
 * leaves the movement without a merchant, so Finance stores the placeholder
 * and keeps `merchantId` null.
 */
export function withoutAccountHolderMerchant({
  classification,
  holderNames,
}: {
  classification: EmailClassification;
  holderNames: readonly string[];
}): EmailClassification {
  const transaction = classification.transaction;
  if (
    !transaction?.merchant ||
    !isAccountHolderName(transaction.merchant, holderNames)
  ) {
    return classification;
  }
  const withoutMerchant = { ...transaction };
  delete withoutMerchant.merchant;
  return validateEmailClassification({
    ...classification,
    transaction: withoutMerchant,
  });
}
