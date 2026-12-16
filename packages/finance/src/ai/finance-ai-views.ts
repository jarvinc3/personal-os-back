import type { JsonObject } from '@personal-os/contracts';
import { toMoney, type MoneyLike } from '../shared/domain/money';

/** Un movimiento como lo ve el agente: lo justo para decidir, no el contrato HTTP. */
export type AiTransactionView = {
  transactionId: string;
  date: string;
  type: string;
  amount: string;
  currency: string;
  status: string;
  merchant: string | null;
  description: string | null;
  categoryId: string | null;
  categoryName: string | null;
  accountId: string | null;
  accountName: string | null;
  cardId: string | null;
  cardName: string | null;
  transferToAccountName: string | null;
  transferToCardName: string | null;
};

/** Lo que la vista necesita de un movimiento ya mapeado por la fachada. */
export type MappedTransactionLike = {
  id: string;
  accountId: string | null;
  accountName: string | null;
  cardId: string | null;
  cardName: string | null;
  type: string;
  amount: string;
  currency: string;
  status: string;
  merchant: string | null;
  description: string | null;
  categoryId: string | null;
  transactionDate: string;
  transferToAccountName: string | null;
  transferToCardName: string | null;
};

const NULLABLE_STRING: JsonObject = { type: ['string', 'null'] };

export const TRANSACTION_VIEW_PROPERTIES: Record<string, JsonObject> = {
  transactionId: { type: 'string' },
  date: { type: 'string' },
  type: { type: 'string' },
  amount: { type: 'string' },
  currency: { type: 'string' },
  status: { type: 'string' },
  merchant: NULLABLE_STRING,
  description: NULLABLE_STRING,
  categoryId: NULLABLE_STRING,
  categoryName: NULLABLE_STRING,
  accountId: NULLABLE_STRING,
  accountName: NULLABLE_STRING,
  cardId: NULLABLE_STRING,
  cardName: NULLABLE_STRING,
  transferToAccountName: NULLABLE_STRING,
  transferToCardName: NULLABLE_STRING,
};

/** Un importe con los dos decimales del contrato de dinero (ADR-002). */
export function moneyText(value: MoneyLike): string {
  return toMoney(value).toFixed(2);
}

/** Un importe opcional; `null` se queda como ausencia, no como cero. */
export function nullableMoneyText(value: MoneyLike): string | null {
  return value === null ? null : moneyText(value);
}

/** Una fecha-hora obligatoria del dominio como el ISO que publica el REST. */
export function dateTimeText(value: Date | string): string;
/** Una fecha-hora opcional del dominio, o `null` si no existe. */
export function dateTimeText(
  value: Date | string | null | undefined,
): string | null;
export function dateTimeText(
  value: Date | string | null | undefined,
): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return value instanceof Date ? value.toISOString() : value;
}

/** Un día obligatorio del dominio como `AAAA-MM-DD`, o el texto que ya venía. */
export function dayText(value: Date | string): string;
/** Un día opcional del dominio, o `null` si no existe. */
export function dayText(value: Date | string | null | undefined): string | null;
export function dayText(
  value: Date | string | null | undefined,
): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

export function asObject(value: unknown): JsonObject | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}

/** Un texto ya validado de un JSON; null si el valor no es una cadena. */
export function textValue(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export function transactionView({
  row,
  categoryName,
}: {
  row: MappedTransactionLike;
  categoryName: string | null;
}): AiTransactionView {
  return {
    transactionId: row.id,
    date: row.transactionDate,
    type: row.type,
    amount: moneyText(row.amount),
    currency: row.currency,
    status: row.status,
    merchant: row.merchant,
    description: row.description,
    categoryId: row.categoryId,
    categoryName,
    accountId: row.accountId,
    accountName: row.accountName,
    cardId: row.cardId,
    cardName: row.cardName,
    transferToAccountName: row.transferToAccountName,
    transferToCardName: row.transferToCardName,
  };
}

/** El esquema JSON de una vista de movimiento, para el `outputSchema`. */
export function transactionViewSchema(): JsonObject {
  return {
    type: 'object',
    properties: { ...TRANSACTION_VIEW_PROPERTIES },
    required: Object.keys(TRANSACTION_VIEW_PROPERTIES),
    additionalProperties: false,
  };
}

/** El validador de salida de cualquier capacidad que devuelva un movimiento. */
export function validateTransactionView(value: unknown): JsonObject {
  const view = asObject(value);
  if (
    !view ||
    typeof view.transactionId !== 'string' ||
    typeof view.date !== 'string' ||
    typeof view.amount !== 'string' ||
    typeof view.currency !== 'string' ||
    typeof view.status !== 'string'
  ) {
    throw new Error('Finance transaction view is invalid');
  }
  return view;
}

/** Nombre de cada categoría visible, para pintar el movimiento sin otra llamada. */
export function categoryNameMap(
  categories: readonly { id: string; name: string }[],
): Map<string, string> {
  return new Map(categories.map((category) => [category.id, category.name]));
}
