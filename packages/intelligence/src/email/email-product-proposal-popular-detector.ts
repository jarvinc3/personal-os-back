import type { DetectedEmailProductProposal } from './email-product-proposal-detector';

export type EmailProductProposalDetectionInput = {
  fromDomain: string;
  subject: string;
  body: string;
  movementClass: string | null;
  accountNumberLast4: string | null;
  last4: string | null;
  currency: string | null;
  merchant: string | null;
};

const POPULAR_DOMAINS = ['popularenlinea.com', 'popular.com.do'] as const;
const POPULAR_INSTITUTION = {
  name: 'Banco Popular Dominicano',
  type: 'bank' as const,
  country: 'DO' as const,
};
const POPULAR_PRODUCT_LABEL = 'Popular';
const LAST_FOUR_PATTERN = /^\d{4}$/;
const CARD_MOVEMENT_CLASSES = new Set(['ATM_WITHDRAWAL', 'PURCHASE', 'REFUND']);
const ACCOUNT_MOVEMENT_CLASSES = new Set([
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'PAYROLL',
  'INCOME',
  'FEE',
  'OTHER',
  'CARD_PAYMENT',
]);
const DESTINATION_MOVEMENT_CLASSES = new Set([
  'TRANSFER_IN',
  'PAYROLL',
  'INCOME',
]);

export function popularInstitutionDomain(fromDomain: string): string | null {
  const normalized = fromDomain.trim().toLowerCase();
  return (
    POPULAR_DOMAINS.find(
      (domain) => normalized === domain || normalized.endsWith(`.${domain}`),
    ) ?? null
  );
}

/**
 * Para bancos distintos de BHD se parte de la clasificación ya guardada en la
 * señal: si no dejó últimos 4 confiables de tarjeta o cuenta, no se propone.
 */
export function detectPopularEmailProductProposal(
  input: EmailProductProposalDetectionInput,
): DetectedEmailProductProposal[] {
  const domain = popularInstitutionDomain(input.fromDomain);
  if (!domain) {
    return [];
  }
  const movementClass = input.movementClass ?? '';
  const text = `${input.subject}\n${input.body}`;
  const currency = readCurrency({ currency: input.currency, text });
  const institution = { ...POPULAR_INSTITUTION, domain };
  const isCardMovement = CARD_MOVEMENT_CLASSES.has(movementClass);
  const detections: DetectedEmailProductProposal[] = [];
  const cardLastFour = input.last4;
  if (
    (isCardMovement || movementClass === 'CARD_PAYMENT') &&
    isReliableLastFour(cardLastFour)
  ) {
    detections.push(
      readCardDetection({
        input,
        text,
        currency,
        institution,
        movementClass,
        lastFour: cardLastFour,
      }),
    );
  }
  const accountLastFour = input.accountNumberLast4;
  if (
    (isCardMovement || ACCOUNT_MOVEMENT_CLASSES.has(movementClass)) &&
    isReliableLastFour(accountLastFour)
  ) {
    detections.push(
      readAccountDetection({
        movementClass,
        lastFour: accountLastFour,
        currency,
        institution,
        isCardMovement,
      }),
    );
  }
  return detections;
}

function readCardDetection({
  input,
  text,
  currency,
  institution,
  movementClass,
  lastFour,
}: {
  input: EmailProductProposalDetectionInput;
  text: string;
  currency: string;
  institution: DetectedEmailProductProposal['institution'];
  movementClass: string;
  lastFour: string;
}): DetectedEmailProductProposal {
  const label = readCardLabel(text);
  return {
    productType: 'CARD',
    name: label ?? `Tarjeta ${POPULAR_PRODUCT_LABEL} ****${lastFour}`,
    lastFour,
    currency,
    accountType: null,
    cardType: readCardType({
      text,
      movementClass,
      hasAccount: isReliableLastFour(input.accountNumberLast4),
    }),
    network: readCardNetwork(text),
    institution,
    evidence: { label: 'Tarjeta', lastFour, side: 'CARD' },
  };
}

function readAccountDetection({
  movementClass,
  lastFour,
  currency,
  institution,
  isCardMovement,
}: {
  movementClass: string;
  lastFour: string;
  currency: string;
  institution: DetectedEmailProductProposal['institution'];
  isCardMovement: boolean;
}): DetectedEmailProductProposal {
  const side = DESTINATION_MOVEMENT_CLASSES.has(movementClass)
    ? 'DESTINATION'
    : 'SOURCE';
  return {
    productType: 'ACCOUNT',
    name: `Cuenta ${POPULAR_PRODUCT_LABEL} ****${lastFour}`,
    lastFour,
    currency,
    accountType: null,
    cardType: null,
    network: null,
    institution,
    evidence: {
      label: isCardMovement ? 'Cuenta asociada' : 'Cuenta',
      lastFour,
      side,
    },
  };
}

function isReliableLastFour(value: string | null): value is string {
  return value !== null && LAST_FOUR_PATTERN.test(value);
}

function readCardLabel(text: string): string | null {
  const patterns = [
    /tarjeta\s+([^,\r\n]{1,80}?)(?:,?\s+terminada\s+en|\s+#\s*\d{4})/i,
    /(?:utilizar|usar)\s+su\s+([^,\r\n]{1,80}?)(?:,?\s+terminada\s+en|\s+#\s*\d{4})/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    const label = match?.[1]?.trim().replace(/\s+/g, ' ');
    if (label) {
      return label;
    }
  }
  return null;
}

function readCardType({
  text,
  movementClass,
  hasAccount,
}: {
  text: string;
  movementClass: string;
  hasAccount: boolean;
}): DetectedEmailProductProposal['cardType'] {
  if (movementClass === 'CARD_PAYMENT') {
    return 'CREDIT';
  }
  const normalized = normalizeText(text);
  if (/\bcredito\b|\bcredit\b/.test(normalized)) {
    return 'CREDIT';
  }
  if (/\bdebito\b|\bdebit\b/.test(normalized)) {
    return 'DEBIT';
  }
  if (movementClass === 'ATM_WITHDRAWAL' || hasAccount) {
    return 'DEBIT';
  }
  return null;
}

function readCardNetwork(
  text: string,
): DetectedEmailProductProposal['network'] {
  const normalized = normalizeText(text);
  if (normalized.includes('visa')) {
    return 'VISA';
  }
  if (normalized.includes('mastercard') || normalized.includes('master card')) {
    return 'MASTERCARD';
  }
  if (normalized.includes('amex') || normalized.includes('american express')) {
    return 'AMEX';
  }
  if (normalized.includes('discover')) {
    return 'DISCOVER';
  }
  return null;
}

function readCurrency({
  currency,
  text,
}: {
  currency: string | null;
  text: string;
}): string {
  const normalized = currency?.trim().toUpperCase() ?? '';
  if (/^[A-Z]{3}$/.test(normalized)) {
    return normalized;
  }
  if (/(?:US\$|\bUSD\b)/i.test(text)) {
    return 'USD';
  }
  return 'DOP';
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}
