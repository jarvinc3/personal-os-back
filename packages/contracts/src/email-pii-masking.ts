/**
 * Enmascaramiento determinista de datos personales en texto de correo antes de
 * que viaje a un proveedor externo de IA. No altera el texto guardado: se
 * aplica en la frontera del payload.
 */
export const HOLDER_PLACEHOLDER = '[TITULAR]';
export const EMAIL_PLACEHOLDER = '[EMAIL]';
export const DOCUMENT_PLACEHOLDER = '[DOCUMENTO]';
export const PHONE_PLACEHOLDER = '[TELEFONO]';
export const ACCOUNT_MASK_PREFIX = '****';

export type EmailPiiMaskingInput = {
  readonly text: string;
  readonly holderNames?: readonly string[];
  readonly holderEmails?: readonly string[];
  readonly preserveEmailDomains?: readonly string[];
};

type TextSpan = {
  readonly start: number;
  readonly end: number;
  readonly replacement: string;
};

type WordToken = {
  readonly start: number;
  readonly end: number;
  readonly normalized: string;
};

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

const EMAIL_ADDRESS_PATTERN =
  /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const WORD_PATTERN = /[\p{L}\p{N}]+/gu;

const DOCUMENT_WITH_DASHES_PATTERN = /(?<!\d)\d{3}-\d{7}-\d(?!\d)/gu;
const MASKED_DOCUMENT_PATTERN =
  /(?<![\p{L}\p{N}Xx])[Xx]{3}-[Xx]{4}-\d{4}(?![\p{L}\p{N}])/gu;
const CONTIGUOUS_DOCUMENT_PATTERN = /(?<![\p{L}\p{N}])\d{11}(?![\p{L}\p{N}])/gu;
const DOCUMENT_LABEL_PATTERN =
  /(?:c[eé]dula|documento|identificaci[oó]n|dni|pasaporte)\b/i;

const PHONE_SHORT_PATTERN =
  /(?<!\d)(?:\+?1[\s.-]?)?\+?\(?(?:809|829|849)\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/g;
const PHONE_SEPARATED_PATTERN =
  /(?<!\d)\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?!\d)/g;

const IBAN_PATTERN =
  /(?<![\p{L}\p{N}])(?:[A-Z]{2}\d{2})[A-Z0-9*]{10,34}(?![\p{L}\p{N}])/giu;
const MASKED_ACCOUNT_PATTERN =
  /(?<![\p{L}\p{N}*Xx])(?=[\dXx* _-]*\d)(?=[\dXx* _-]*[*Xx])[0-9Xx*][\dXx* _-]{4,}[0-9Xx*](?![\p{L}\p{N}*Xx])/gu;
const LONG_ACCOUNT_PATTERN =
  /(?<![\p{L}\p{N}-])\d(?:[\d -]{8,40})\d(?![\p{L}\p{N}])/gu;

const IMMEDIATE_REFERENCE_LABEL_PATTERN =
  /(?:referencia|confirmaci[oó]n|miembro|servicio|reverso|reversi[oó]n|contracargo|autorizaci[oó]n|c[oó]digo)\s*[:#-]?\s*$/i;

/**
 * Reemplaza nombres del titular, correos personales, documentos, teléfonos y
 * cuentas o tarjetas largas por placeholders estables. Montos, monedas, fechas,
 * comercios, referencias y los últimos 4 de cuentas o tarjetas se conservan.
 */
export function maskEmailPii({
  text,
  holderNames = [],
  holderEmails = [],
  preserveEmailDomains = [],
}: EmailPiiMaskingInput): string {
  if (!text) {
    return text;
  }
  let masked = replaceEmailAddresses(text, holderEmails, preserveEmailDomains);
  masked = replaceDocuments(masked);
  masked = replacePhones(masked);
  masked = replaceAccounts(masked);
  return replaceHolderNames(masked, holderNames);
}

function replaceEmailAddresses(
  text: string,
  holderEmails: readonly string[],
  preserveEmailDomains: readonly string[],
): string {
  const holderEmailSet = new Set(
    holderEmails.map((email) => email.trim().toLowerCase()),
  );
  const preservedDomains = preserveEmailDomains
    .map((domain) => domain.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);
  return text.replace(EMAIL_ADDRESS_PATTERN, (match) => {
    const lower = match.toLowerCase();
    if (holderEmailSet.has(lower)) {
      return EMAIL_PLACEHOLDER;
    }
    const domain = lower.slice(lower.lastIndexOf('@') + 1);
    if (preservedDomains.some((preserved) => isSameDomain(domain, preserved))) {
      return match;
    }
    return EMAIL_PLACEHOLDER;
  });
}

function isSameDomain(domain: string, preserved: string): boolean {
  return domain === preserved || domain.endsWith(`.${preserved}`);
}

function replaceDocuments(text: string): string {
  let masked = replacePattern(
    text,
    DOCUMENT_WITH_DASHES_PATTERN,
    () => DOCUMENT_PLACEHOLDER,
  );
  masked = replacePattern(
    masked,
    MASKED_DOCUMENT_PATTERN,
    () => DOCUMENT_PLACEHOLDER,
  );
  return replacePattern(
    masked,
    CONTIGUOUS_DOCUMENT_PATTERN,
    (match, matchIndex, whole) =>
      hasDocumentLabelBefore(whole, matchIndex) ? DOCUMENT_PLACEHOLDER : match,
  );
}

function replacePhones(text: string): string {
  const maskedShort = replacePattern(
    text,
    PHONE_SHORT_PATTERN,
    (match, matchIndex, whole) =>
      isReferenceValue(whole, matchIndex) ? match : PHONE_PLACEHOLDER,
  );
  return replacePattern(
    maskedShort,
    PHONE_SEPARATED_PATTERN,
    (match, matchIndex, whole) =>
      isReferenceValue(whole, matchIndex) ? match : PHONE_PLACEHOLDER,
  );
}

function replaceAccounts(text: string): string {
  let masked = replacePattern(text, IBAN_PATTERN, (match, matchIndex, whole) =>
    isReferenceValue(whole, matchIndex) ? match : accountPlaceholder(match),
  );
  masked = replacePattern(
    masked,
    MASKED_ACCOUNT_PATTERN,
    (match, matchIndex, whole) =>
      isReferenceValue(whole, matchIndex) ? match : accountPlaceholder(match),
  );
  return replacePattern(
    masked,
    LONG_ACCOUNT_PATTERN,
    (match, matchIndex, whole) => {
      const digitCount = match.replace(/\D/g, '').length;
      if (digitCount < 10) {
        return match;
      }
      if (isReferenceValue(whole, matchIndex)) {
        return match;
      }
      return accountPlaceholder(match);
    },
  );
}

function accountPlaceholder(token: string): string {
  const digits = token.replace(/\D/g, '');
  const lastFour = digits.slice(-4);
  return lastFour.length === 4
    ? `${ACCOUNT_MASK_PREFIX}${lastFour}`
    : ACCOUNT_MASK_PREFIX;
}

function replaceHolderNames(
  text: string,
  holderNames: readonly string[],
): string {
  let masked = text;
  for (const holderName of holderNames) {
    const holderTokens = holderNameTokens(holderName);
    if (!holderTokens.length) {
      continue;
    }
    masked = maskSingleHolder(masked, holderTokens);
  }
  return masked;
}

function holderNameTokens(rawName: string): string[] {
  return rawName
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 1 && !HONORIFICS.has(token));
}

function maskSingleHolder(
  text: string,
  holderTokens: readonly string[],
): string {
  const holderSet = new Set(holderTokens);
  const firstToken = holderTokens[0];
  if (!firstToken) {
    return text;
  }
  const tokens = wordTokens(text);
  const replacements: TextSpan[] = [];
  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index];
    if (!token || !holderSet.has(token.normalized)) {
      index += 1;
      continue;
    }
    const run = readHolderRun({ tokens, start: index, holderSet });
    if (isHolderVariant({ run: run.significant, holderSet, firstToken })) {
      const last = tokens[run.endIndex];
      if (last) {
        replacements.push({
          start: token.start,
          end: last.end,
          replacement: HOLDER_PLACEHOLDER,
        });
      }
    }
    index = run.endIndex + 1;
  }
  return applyReplacements(text, replacements);
}

function wordTokens(text: string): WordToken[] {
  const tokens: WordToken[] = [];
  for (const match of text.matchAll(WORD_PATTERN)) {
    const start = match.index ?? 0;
    tokens.push({
      start,
      end: start + match[0].length,
      normalized: normalizeToken(match[0]),
    });
  }
  return tokens;
}

function normalizeToken(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function readHolderRun({
  tokens,
  start,
  holderSet,
}: {
  tokens: readonly WordToken[];
  start: number;
  holderSet: ReadonlySet<string>;
}): { significant: string[]; endIndex: number } {
  const significant: string[] = [];
  let cursor = start;
  let endIndex = start;
  while (cursor < tokens.length) {
    const current = tokens[cursor];
    if (!current) {
      break;
    }
    if (holderSet.has(current.normalized)) {
      significant.push(current.normalized);
      endIndex = cursor;
      cursor += 1;
      continue;
    }
    const next = tokens[cursor + 1];
    if (
      current.normalized.length === 1 &&
      significant.length > 0 &&
      next &&
      holderSet.has(next.normalized)
    ) {
      endIndex = cursor;
      cursor += 1;
      continue;
    }
    break;
  }
  return { significant, endIndex };
}

function isHolderVariant({
  run,
  holderSet,
  firstToken,
}: {
  run: readonly string[];
  holderSet: ReadonlySet<string>;
  firstToken: string;
}): boolean {
  if (!run.length || !run.includes(firstToken)) {
    return false;
  }
  if (holderSet.size === 1) {
    return run.length === 1;
  }
  return run.length >= 2 && run.every((token) => holderSet.has(token));
}

function hasDocumentLabelBefore(text: string, index: number): boolean {
  const before = text.slice(Math.max(0, index - 40), index);
  return DOCUMENT_LABEL_PATTERN.test(before);
}

function isReferenceValue(text: string, index: number): boolean {
  const before = text.slice(Math.max(0, index - 60), index);
  return IMMEDIATE_REFERENCE_LABEL_PATTERN.test(before);
}

function replacePattern(
  text: string,
  pattern: RegExp,
  replacer: (match: string, index: number, whole: string) => string,
): string {
  const replacements: TextSpan[] = [];
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    replacements.push({
      start,
      end: start + match[0].length,
      replacement: replacer(match[0], start, text),
    });
  }
  return applyReplacements(text, replacements);
}

function applyReplacements(
  text: string,
  replacements: readonly TextSpan[],
): string {
  if (!replacements.length) {
    return text;
  }
  const ordered = [...replacements].sort(
    (left, right) => left.start - right.start,
  );
  let cursor = 0;
  let output = '';
  for (const replacement of ordered) {
    if (replacement.start < cursor) {
      continue;
    }
    output += text.slice(cursor, replacement.start);
    output += replacement.replacement;
    cursor = replacement.end;
  }
  return output + text.slice(cursor);
}
