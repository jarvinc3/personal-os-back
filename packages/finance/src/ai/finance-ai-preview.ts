import {
  AI_ACTION_PREVIEW_EXAMPLE_LIMIT,
  type AiActionPreview,
  type AiActionPreviewExample,
} from '@personal-os/contracts';

/** Aviso de toda acción irreversible, antes de que el usuario confirme. */
export const IRREVERSIBLE_WARNING =
  'Esta acción no se puede deshacer, así que no habrá botón para revertirla.';

const MONEY_FORMAT = new Intl.NumberFormat('es-DO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Un importe ya decimal del dominio como texto legible de la tarjeta. */
export function previewMoney(amount: string, currency: string): string {
  const value = Number(amount);
  if (!Number.isFinite(value)) {
    return `${currency} ${amount}`;
  }
  return `${currency} ${MONEY_FORMAT.format(value)}`;
}

/** «1 cuenta» / «142 movimientos»: el número con su sustantivo en plural. */
export function previewCount(
  count: number,
  singular: string,
  plural: string,
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Una lista en español: «a, b y c». */
export function previewList(parts: readonly string[]): string {
  if (parts.length <= 1) {
    return parts[0] ?? '';
  }
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

/**
 * La vista previa de una acción de Finanzas. Recorta los ejemplos al tope del
 * contrato: la tarjeta nunca recibe una lista que nadie lee.
 */
export function financePreview({
  summary,
  total,
  examples = [],
  warnings = [],
}: {
  summary: string;
  total: number;
  examples?: readonly AiActionPreviewExample[];
  warnings?: readonly string[];
}): AiActionPreview {
  return {
    summary,
    total,
    examples: examples.slice(0, AI_ACTION_PREVIEW_EXAMPLE_LIMIT),
    warnings,
  };
}

/** Una fecha de día, ya como la publica el contrato HTTP, sin la hora. */
export function previewDay(value: string): string {
  return value.slice(0, 10);
}
