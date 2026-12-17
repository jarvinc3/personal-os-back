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

const WORD_PATTERN = /[\p{L}\p{N}]+/gu;

type HolderNameMaskingInput = {
  readonly text: string;
  readonly holderNames: readonly string[];
  readonly placeholder: string;
};

/** Sustituye el nombre del titular y sus variantes directas por el placeholder. */
export function maskHolderNames({
  text,
  holderNames,
  placeholder,
}: HolderNameMaskingInput): string {
  let masked = text;
  for (const holderName of holderNames) {
    const holderTokens = holderNameTokens(holderName);
    if (!holderTokens.length) {
      continue;
    }
    masked = maskSingleHolder({ text: masked, holderTokens, placeholder });
  }
  return masked;
}

function normalizeName(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
}

function holderNameTokens(rawName: string): string[] {
  return normalizeName(rawName)
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 1 && !HONORIFICS.has(token));
}

function maskSingleHolder({
  text,
  holderTokens,
  placeholder,
}: {
  text: string;
  holderTokens: readonly string[];
  placeholder: string;
}): string {
  const holderSet = new Set(holderTokens);
  const firstToken = holderTokens[0];
  if (!firstToken) {
    return text;
  }
  const tokens = wordTokens(text);
  let output = '';
  let cursor = 0;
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
        output += text.slice(cursor, token.start) + placeholder;
        cursor = last.end;
      }
    }
    index = run.endIndex + 1;
  }
  return cursor === 0 ? text : output + text.slice(cursor);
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
  return normalizeName(value).replace(/[^A-Z0-9]/g, '');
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
