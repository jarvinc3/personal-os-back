import type { JsonObject, JsonValue } from '@personal-os/contracts';

/**
 * Convierte un valor de dominio a JSON seguro para la salida de una capacidad:
 * las fechas van en ISO 8601, las secuencias grandes en texto y `undefined` se
 * omite. Un tipo que JSON no puede representar falla en vez de esconderse.
 */
export function toJsonValue(value: unknown): JsonValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('Capability output contains a non-finite number');
    }
    return value;
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map(toJsonValue);
  }
  if (typeof value === 'object') {
    const output: JsonObject = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry !== undefined) {
        output[key] = toJsonValue(entry);
      }
    }
    return output;
  }
  throw new Error('Capability output contains a non-JSON value');
}

export function toJsonObject(value: Record<string, unknown>): JsonObject {
  const converted = toJsonValue(value);
  if (
    converted === null ||
    typeof converted !== 'object' ||
    Array.isArray(converted)
  ) {
    throw new Error('Capability output must be a JSON object');
  }
  return converted;
}

/** Lee un objeto guardado como JSON sin confiar en su forma. */
export function readJsonObject(value: unknown): JsonObject | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return toJsonObject(value as Record<string, unknown>);
}
