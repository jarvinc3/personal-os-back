import type { InstitutionCatalogEntry } from '@personal-os/contracts';
import type { DetectedEmailProductProposal } from './email-product-proposal-detector';
import { resolveProposalInstitution } from './email-product-proposal-banks';

export type EmailProductProposalDetectionInput = {
  fromDomain: string;
  subject: string;
  body: string;
  movementClass: string | null;
  accountNumberLast4: string | null;
  last4: string | null;
  currency: string | null;
  merchant: string | null;
  serviceProvider?: string | null;
  serviceName?: string | null;
  serviceDescription?: string | null;
};

type ProposalInstitution = DetectedEmailProductProposal['institution'];

const LAST_FOUR_PATTERN = /^\d{4}$/;
const MOVEMENT_CLASS = {
  ATM_WITHDRAWAL: 'ATM_WITHDRAWAL',
  PURCHASE: 'PURCHASE',
  REFUND: 'REFUND',
  TRANSFER_OUT: 'TRANSFER_OUT',
  TRANSFER_IN: 'TRANSFER_IN',
  PAYROLL: 'PAYROLL',
  INCOME: 'INCOME',
  FEE: 'FEE',
  OTHER: 'OTHER',
  CARD_PAYMENT: 'CARD_PAYMENT',
} as const;
const CARD_MOVEMENT_CLASSES = new Set<string>([
  MOVEMENT_CLASS.ATM_WITHDRAWAL,
  MOVEMENT_CLASS.PURCHASE,
  MOVEMENT_CLASS.REFUND,
]);
const ACCOUNT_MOVEMENT_CLASSES = new Set<string>([
  MOVEMENT_CLASS.TRANSFER_OUT,
  MOVEMENT_CLASS.TRANSFER_IN,
  MOVEMENT_CLASS.PAYROLL,
  MOVEMENT_CLASS.INCOME,
  MOVEMENT_CLASS.FEE,
  MOVEMENT_CLASS.OTHER,
  MOVEMENT_CLASS.CARD_PAYMENT,
]);
const DESTINATION_MOVEMENT_CLASSES = new Set<string>([
  MOVEMENT_CLASS.TRANSFER_IN,
  MOVEMENT_CLASS.PAYROLL,
  MOVEMENT_CLASS.INCOME,
]);

/**
 * Propone tarjetas y cuentas de cualquier banco a partir de la clasificación
 * guardada en la señal: sin últimos 4 confiables de tarjeta o cuenta no propone.
 */
export function detectGenericEmailProductProposal(
  input: EmailProductProposalDetectionInput,
  catalog: readonly InstitutionCatalogEntry[],
): DetectedEmailProductProposal[] {
  const institution = resolveProposalInstitution(catalog, input.fromDomain);
  if (!institution) {
    return [];
  }
  return detectBankEmailProductProposal({
    input,
    institution,
    productLabel: institution.name,
  });
}

export function detectBankEmailProductProposal({
  input,
  institution,
  productLabel,
}: {
  input: EmailProductProposalDetectionInput;
  institution: ProposalInstitution;
  productLabel: string;
}): DetectedEmailProductProposal[] {
  const movementClass = input.movementClass ?? '';
  const text = `${input.subject}\n${input.body}`;
  const currency = readCurrency({ currency: input.currency, text });
  const isCardMovement = CARD_MOVEMENT_CLASSES.has(movementClass);
  const detections: DetectedEmailProductProposal[] = [];
  const cardLastFour = input.last4;
  if (
    (isCardMovement || movementClass === MOVEMENT_CLASS.CARD_PAYMENT) &&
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
        productLabel,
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
        productLabel,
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
  productLabel,
}: {
  input: EmailProductProposalDetectionInput;
  text: string;
  currency: string;
  institution: ProposalInstitution;
  movementClass: string;
  lastFour: string;
  productLabel: string;
}): DetectedEmailProductProposal {
  const label = readCardLabel(text);
  return {
    productType: 'CARD',
    name: label ?? `Tarjeta ${productLabel} ****${lastFour}`,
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
  productLabel,
}: {
  movementClass: string;
  lastFour: string;
  currency: string;
  institution: ProposalInstitution;
  isCardMovement: boolean;
  productLabel: string;
}): DetectedEmailProductProposal {
  const side = DESTINATION_MOVEMENT_CLASSES.has(movementClass)
    ? 'DESTINATION'
    : 'SOURCE';
  return {
    productType: 'ACCOUNT',
    name: `Cuenta ${productLabel} ****${lastFour}`,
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
    if (match?.[1]) {
      return normalizeCardLabel(match[1]);
    }
  }
  return null;
}

/**
 * Quita las muletillas de la plantilla («de Crédito», «titular-») para dejar
 * el nombre comercial de la tarjeta, como «Visa Gold Sirena APAP» o «Clásica».
 */
function normalizeCardLabel(rawLabel: string): string {
  const collapsed = rawLabel.trim().replace(/\s+/g, ' ');
  const label = collapsed
    .replace(/^de\s+/i, '')
    .replace(/^(?:cr[eé]dito|d[eé]bito)\s+(?=\S)/i, '')
    .replace(/^titular[-\s]+/i, '');
  return label || collapsed;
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
  if (movementClass === MOVEMENT_CLASS.CARD_PAYMENT) {
    return 'CREDIT';
  }
  const normalized = normalizeText(text);
  if (/\bcredito\b|\bcredit\b/.test(normalized)) {
    return 'CREDIT';
  }
  if (/\bdebito\b|\bdebit\b/.test(normalized)) {
    return 'DEBIT';
  }
  if (movementClass === MOVEMENT_CLASS.ATM_WITHDRAWAL || hasAccount) {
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
