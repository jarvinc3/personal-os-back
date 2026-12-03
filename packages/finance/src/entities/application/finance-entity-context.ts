import type { JsonObject } from '@personal-os/contracts';

/** Nombre legible de una entidad de Finance, en orden de preferencia. */
const NAME_FIELDS = [
  'name',
  'merchantName',
  'merchant',
  'description',
  'number',
  'label',
] as const;

/** Datos de la entidad que ayudan al agente a hablar de ella sin adivinar. */
const SUMMARY_FIELDS = [
  'type',
  'amount',
  'currency',
  'ledgerAmount',
  'amountBaseCurrency',
  'amountSpent',
  'amountLimit',
  'effectiveLimit',
  'alertThresholdPct',
  'balance',
  'currentBalance',
  'availableBalance',
  'targetAmount',
  'currentAmount',
  'status',
  'periodType',
  'periodStart',
  'periodEnd',
  'transactionDate',
  'dueDate',
] as const;

const SUMMARY_MAX_FIELDS = 8;
const SUMMARY_MAX_CHARS = 400;

type EntityContextInput = {
  /** Tipo tal como lo publica el contrato de chat (`budget`, `savings_goal`…). */
  type: string;
  id: string;
  entity: unknown;
};

/**
 * Recorte de la entidad que el usuario está viendo. La entidad ya se validó como
 * propia; esto solo evita mandar el DTO completo al prompt y le da al agente un
 * nombre y los números que necesita.
 */
export function toFinanceEntityContext({
  type,
  id,
  entity,
}: EntityContextInput): JsonObject {
  if (!isRecord(entity)) {
    return { type, id, name: type, summary: '' };
  }
  return {
    type,
    id,
    name: readName(entity) ?? type,
    summary: readSummary(entity),
  };
}

function readName(entity: Record<string, unknown>): string | null {
  for (const field of NAME_FIELDS) {
    const value = entity[field];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return nestedName(entity);
}

/** Categoría o institución: el nombre que el usuario reconoce en la vista. */
function nestedName(entity: Record<string, unknown>): string | null {
  for (const field of ['category', 'institution'] as const) {
    const nested = entity[field];
    if (isRecord(nested) && typeof nested.name === 'string' && nested.name) {
      return nested.name;
    }
  }
  return null;
}

function readSummary(entity: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const field of SUMMARY_FIELDS) {
    const value = entity[field];
    if (
      typeof value !== 'string' &&
      typeof value !== 'number' &&
      typeof value !== 'boolean'
    ) {
      continue;
    }
    parts.push(`${field}: ${String(value)}`);
    if (parts.length >= SUMMARY_MAX_FIELDS) {
      break;
    }
  }
  return parts.join('; ').slice(0, SUMMARY_MAX_CHARS);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
