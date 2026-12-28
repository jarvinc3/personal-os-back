import type { EmailProductHints } from '@personal-os/contracts';
import {
  CARD_ALERT_PURCHASE_TYPE,
  collapseWhitespace,
  extractBhdTransactionDate,
  isBhdEmail,
  NOT_APPLIED_PATTERN,
  readBhdCardAlertRow,
} from './bhd-email-grounding';
import { extractCurrencyFromText } from './email-currency-grounding';
import { isAccountHolderName } from './account-holder';
import {
  validateEmailClassification,
  type EmailClassification,
} from './email-classification.util';

/**
 * Los formatos fijos de BHD se leen del texto y no llaman al modelo: el banco
 * escribe los mismos campos siempre, y así el resultado no cambia cuando rota
 * el proveedor de IA. Un correo que no encaja en ninguno sigue el camino de
 * siempre.
 */
const BHD_FORMAT_CONFIDENCE = 0.99;

const FINANCE_ROUTE = 'FINANCE';

const OWN_PRODUCTS_ORIGIN_PATTERN = /producto origen:\s*(\S{4,40})/i;
const OWN_PRODUCTS_DESTINATION_PATTERN = /producto destino:\s*(\S{4,40})/i;
const CONFIRMATION_PATTERN = /n[uú]mero de confirmaci[oó]n:\s*(\S{6,60})/i;
const AMOUNT_PATTERN = /monto:\s*(?:RD\$|US\$)?\s*([\d.,]+)/i;
const INCOMING_PRODUCT_PATTERN = /producto\s*:\s*(\S{4,40})/i;
const INCOMING_TRANSFER_PATTERN = /has recibido una transferencia/i;
const INCOMING_SENDER_PATTERN = /ordenante:\s*(.{1,160}?)monto:/i;
const OWN_PRODUCTS_PATTERN = /producto origen:[\s\S]*producto destino:/i;
const REJECTED_TRANSACTION_NOTICE_PATTERN =
  /la\s+transacci[oó]n\s+realizada\s+no\s+pudo\s+ser\s+aplicada|motivo\s+de\s+rechazo/i;
const STATEMENT_NOTICE_PATTERN =
  /ya est[aá]n disponibles los estados de cuenta/i;
const CARD_LAST4_PATTERN = /#\s*(\d{4})\b/;
/** La alerta de tarjeta se reconoce por su cabecera y su tabla, no por la fila. */
const CARD_ALERT_HEADER_PATTERN = /bhd notificaci[oó]n de transacciones/i;
const CARD_ALERT_SECTION_PATTERN = /detalle de transacciones/i;

const HTML_ENTITIES: Record<string, string> = {
  '&aacute;': 'á',
  '&eacute;': 'é',
  '&iacute;': 'í',
  '&oacute;': 'ó',
  '&uacute;': 'ú',
  '&ntilde;': 'ñ',
  '&uuml;': 'ü',
  '&Aacute;': 'Á',
  '&Eacute;': 'É',
  '&Iacute;': 'Í',
  '&Oacute;': 'Ó',
  '&Uacute;': 'Ú',
  '&Ntilde;': 'Ñ',
  '&amp;': '&',
  '&nbsp;': ' ',
  '&quot;': '"',
  '&#39;': "'",
  '&lt;': '<',
  '&gt;': '>',
};

type BhdFormatInput = {
  fromDomain: string | null | undefined;
  subject: string;
  body: string;
  receivedAt: Date;
  /** Productos propios; `null` cuando el dominio dueño no está disponible. */
  productHints: EmailProductHints | null;
  /** Nombres del titular disponibles en el perfil del usuario. */
  holderNames?: readonly string[];
};

type BhdTransaction = NonNullable<EmailClassification['transaction']>;

/**
 * Devuelve la clasificación cuando el correo es uno de los formatos fijos BHD,
 * y `null` cuando no lo reconoce para que lo atienda el modelo.
 */
export function parseBhdFixedFormat({
  fromDomain,
  subject,
  body,
  receivedAt,
  productHints,
  holderNames = [],
}: BhdFormatInput): EmailClassification | null {
  if (!isBhdEmail(fromDomain)) {
    return null;
  }
  const text = decodeHtmlEntities(`${subject}\n${body}`);
  return (
    readCardAlert({ text, receivedAt, holderNames }) ??
    readRejectedTransactionNotice({ text }) ??
    readOwnProductsTransfer({ text, receivedAt, productHints }) ??
    readIncomingTransfer({ text, receivedAt, holderNames }) ??
    readRecurringPayment({ text, receivedAt, holderNames }) ??
    readStatementNotice({ text })
  );
}

function readRejectedTransactionNotice({
  text,
}: {
  text: string;
}): EmailClassification | null {
  if (!REJECTED_TRANSACTION_NOTICE_PATTERN.test(text)) {
    return null;
  }
  return accountNoticeClassification();
}

function readCardAlert({
  text,
  receivedAt,
  holderNames,
}: {
  text: string;
  receivedAt: Date;
  holderNames: readonly string[];
}): EmailClassification | null {
  if (
    !CARD_ALERT_HEADER_PATTERN.test(text) ||
    !CARD_ALERT_SECTION_PATTERN.test(text)
  ) {
    return null;
  }
  const row = readBhdCardAlertRow(text);
  if (!row) {
    return null;
  }
  const reversal = row.status === 'REVERSED';
  const purchase = row.movementType === CARD_ALERT_PURCHASE_TYPE;
  if (!reversal && !purchase) {
    return null;
  }
  const merchant =
    row.merchant && !isAccountHolderName(row.merchant, holderNames)
      ? row.merchant
      : null;
  return financeClassification({
    transaction: {
      kind: row.status === 'PENDING' ? 'PENDING' : 'TRANSACTION',
      amount: row.amount,
      ...readVerifiedDateAndCurrency({ text, amount: row.amount, receivedAt }),
      direction: reversal ? 'CREDIT' : 'DEBIT',
      movementClass: reversal ? 'REFUND' : 'PURCHASE',
      bankStatusNormalized: row.status,
      statusEvidence: `Estado: ${row.statusText}`,
      ...(merchant ? { merchant } : {}),
      ...readCardLast4(text),
    },
  });
}

function readOwnProductsTransfer({
  text,
  receivedAt,
  productHints,
}: {
  text: string;
  receivedAt: Date;
  productHints: EmailProductHints | null;
}): EmailClassification | null {
  if (!OWN_PRODUCTS_PATTERN.test(text)) {
    return null;
  }
  if (NOT_APPLIED_PATTERN.test(text)) {
    return accountNoticeClassification();
  }
  if (!productHints) {
    return null;
  }
  const originLast4 = readTrailingLast4(OWN_PRODUCTS_ORIGIN_PATTERN, text);
  const destinationLast4 = readTrailingLast4(
    OWN_PRODUCTS_DESTINATION_PATTERN,
    text,
  );
  const amount = readAmount(text);
  const reference = readGroup(CONFIRMATION_PATTERN, text);
  if (!originLast4 || !destinationLast4 || amount === null || !reference) {
    return null;
  }
  const movement = decideOwnProductsMovement({
    destinationLast4,
    productHints,
  });
  return financeClassification({
    transaction: {
      kind: 'TRANSACTION',
      amount,
      ...readVerifiedDateAndCurrency({ text, amount, receivedAt }),
      bankReference: reference,
      accountNumberLast4: originLast4,
      ...movement,
      ...(movement.movementClass === 'CARD_PAYMENT'
        ? {
            bankStatusNormalized: 'COMPLETED',
            statusConfidence: BHD_FORMAT_CONFIDENCE,
            statusEvidence: `Número de confirmación: ${reference}`,
          }
        : {}),
    },
  });
}

/**
 * El destino decide la clase: solo una tarjeta de crédito es un pago de tarjeta,
 * porque el pago de Finance exige una tarjeta de crédito. Cualquier otro
 * destino es una transferencia enviada desde el producto de origen; si el
 * destino no está registrado no se inventa la contraparte, pero la pata de
 * origen sí se registra.
 */
function decideOwnProductsMovement({
  destinationLast4,
  productHints,
}: {
  destinationLast4: string;
  productHints: EmailProductHints;
}): Pick<BhdTransaction, 'movementClass' | 'direction' | 'last4'> {
  if (productHints.creditCardLast4.includes(destinationLast4)) {
    return {
      movementClass: 'CARD_PAYMENT',
      direction: 'DEBIT',
      last4: destinationLast4,
    };
  }
  return { movementClass: 'TRANSFER_OUT', direction: 'TRANSFER' };
}

function readIncomingTransfer({
  text,
  receivedAt,
  holderNames,
}: {
  text: string;
  receivedAt: Date;
  holderNames: readonly string[];
}): EmailClassification | null {
  if (!INCOMING_TRANSFER_PATTERN.test(text)) {
    return null;
  }
  if (NOT_APPLIED_PATTERN.test(text)) {
    return accountNoticeClassification();
  }
  const accountNumberLast4 = readTrailingLast4(INCOMING_PRODUCT_PATTERN, text);
  const amount = readAmount(text);
  if (!accountNumberLast4 || amount === null) {
    return null;
  }
  const sender = readGroup(INCOMING_SENDER_PATTERN, text);
  const merchant =
    sender && !isAccountHolderName(sender, holderNames) ? sender : null;
  return financeClassification({
    transaction: {
      kind: 'TRANSACTION',
      amount,
      ...readVerifiedDateAndCurrency({ text, amount, receivedAt }),
      movementClass: 'TRANSFER_IN',
      direction: 'TRANSFER',
      accountNumberLast4,
      ...(merchant ? { merchant } : {}),
    },
  });
}

const RECURRING_PAYMENT_FAILED_PATTERN =
  /pago de servicio recurrente no aplicado|pago de servicio recurrente rechazado|el pago de servicio no pudo ser aplicado|notificaci[oó]n de recurrencia rechazada|recurrencia rechazada/i;
const RECURRING_PAYMENT_SUCCESS_PATTERN =
  /pago de servicio recurrente satisfactorio|el pago de servicio recurrente fue realizado|pago de servicio recurrente (?:fue )?(?:aplicado|confirmado|exitoso)/i;

/**
 * Aviso de pago de servicio recurrente de BHD. El fallido no crea movimiento;
 * el exitoso conserva proveedor y servicio para que Finance reconozca si es un
 * aporte a un fondo sin un parser por fondo.
 */
function readRecurringPayment({
  text,
  receivedAt,
  holderNames,
}: {
  text: string;
  receivedAt: Date;
  holderNames: readonly string[];
}): EmailClassification | null {
  if (RECURRING_PAYMENT_FAILED_PATTERN.test(text)) {
    return accountNoticeClassification();
  }
  if (!RECURRING_PAYMENT_SUCCESS_PATTERN.test(text)) {
    return null;
  }
  const originLast4 = readTrailingLast4(OWN_PRODUCTS_ORIGIN_PATTERN, text);
  const amount = readAmount(text);
  if (!originLast4 || amount === null) {
    return null;
  }
  const provider = readLabeledValue(text, 'Proveedor del servicio');
  const service = readLabeledValue(text, 'Servicio');
  const description = readLabeledValue(text, 'Descripción');
  const reference = readRecurringReference(text);
  const merchant =
    provider && !isAccountHolderName(provider, holderNames) ? provider : null;
  return financeClassification({
    transaction: {
      kind: 'TRANSACTION',
      amount,
      ...readVerifiedDateAndCurrency({ text, amount, receivedAt }),
      direction: 'DEBIT',
      movementClass: 'OTHER',
      accountNumberLast4: originLast4,
      bankStatusNormalized: 'COMPLETED',
      statusConfidence: BHD_FORMAT_CONFIDENCE,
      statusEvidence: 'Pago de servicio recurrente realizado',
      ...(merchant ? { merchant } : {}),
      ...(provider ? { serviceProvider: provider } : {}),
      ...(service ? { serviceName: service } : {}),
      ...(description ? { serviceDescription: description } : {}),
      ...(reference ? { bankReference: reference } : {}),
    },
  });
}

function readLabeledValue(text: string, label: string): string | null {
  const pattern = new RegExp(
    `(?:^|[\\r\\n])\\s*${escapeRegExp(label)}\\s*:\\s*(?:\\r?\\n\\s*)*([^\\r\\n]+)`,
    'i',
  );
  const value = pattern.exec(text)?.[1]?.trim();
  if (!value || /^[^:]{1,80}:$/.test(value)) {
    return null;
  }
  return value;
}

function readRecurringReference(text: string): string | null {
  const value = readLabeledValue(text, 'Número de confirmación');
  if (!value || !/^[A-Z0-9][A-Z0-9-]{3,60}$/i.test(value)) {
    return null;
  }
  return value;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function readStatementNotice({
  text,
}: {
  text: string;
}): EmailClassification | null {
  if (!STATEMENT_NOTICE_PATTERN.test(text) || AMOUNT_PATTERN.test(text)) {
    return null;
  }
  return validateEmailClassification({
    relevance: true,
    semanticType: 'FIN_STATEMENT_NOTICE',
    routes: [FINANCE_ROUTE],
    confidence: BHD_FORMAT_CONFIDENCE,
  });
}

function accountNoticeClassification(): EmailClassification {
  return validateEmailClassification({
    relevance: true,
    semanticType: 'FIN_ACCOUNT_NOTICE',
    routes: [FINANCE_ROUTE],
    confidence: BHD_FORMAT_CONFIDENCE,
  });
}

function financeClassification({
  transaction,
}: {
  transaction: BhdTransaction;
}): EmailClassification {
  return validateEmailClassification({
    relevance: true,
    semanticType: 'FIN_TRANSACTION',
    routes: [FINANCE_ROUTE],
    transaction,
    confidence: BHD_FORMAT_CONFIDENCE,
  });
}

/**
 * La fecha y la moneda salen del texto con los mismos lectores que el anclaje.
 * Si el texto no las verifico, no se guardan: el movimiento queda en revisión.
 */
function readVerifiedDateAndCurrency({
  text,
  amount,
  receivedAt,
}: {
  text: string;
  amount: number;
  receivedAt: Date;
}): Pick<BhdTransaction, 'currency' | 'transactionDate'> {
  const currency = extractCurrencyFromText(text, amount);
  const transactionDate = extractBhdTransactionDate(text, receivedAt);
  return {
    ...(currency ? { currency: currency.code } : {}),
    ...(transactionDate
      ? { transactionDate: transactionDate.toISOString() }
      : {}),
  };
}

function readCardLast4(text: string): Pick<BhdTransaction, 'last4'> {
  const last4 = readGroup(CARD_LAST4_PATTERN, collapseWhitespace(text));
  return last4 ? { last4 } : {};
}

function readAmount(text: string): number | null {
  const value = readGroup(AMOUNT_PATTERN, text);
  if (!value) {
    return null;
  }
  const amount = Number(value.replace(/,/g, ''));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

/** Los productos llegan enmascarados; los últimos 4 son los del producto. */
export function readTrailingLast4(
  pattern: RegExp,
  text: string,
): string | null {
  const token = readGroup(pattern, text);
  const last4 = token?.match(/(\d{4})$/);
  return last4 ? last4[1] : null;
}

function readGroup(pattern: RegExp, text: string): string | null {
  return pattern.exec(text)?.[1]?.trim() ?? null;
}

function decodeHtmlEntities(text: string): string {
  return text.replace(
    /&(?:[a-zA-Z]+|#\d+);/g,
    (entity) => HTML_ENTITIES[entity] ?? entity,
  );
}
