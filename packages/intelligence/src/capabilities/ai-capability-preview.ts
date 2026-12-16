import {
  AI_ACTION_PREVIEW_EXAMPLE_LIMIT,
  type AiActionPreview,
  type AiActionPreviewExample,
} from '@personal-os/contracts';

/** Aviso de toda acción irreversible, antes de que el usuario confirme. */
export const IRREVERSIBLE_WARNING =
  'Esta acción no se puede deshacer, así que no habrá botón para revertirla.';

/** «1 correo» / «3 correos»: el número con su sustantivo en plural. */
export function previewCount(
  count: number,
  singular: string,
  plural: string,
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/**
 * La vista previa de una acción de Inteligencia. Recorta los ejemplos al tope
 * del contrato: la tarjeta nunca recibe una lista que nadie lee.
 */
export function intelligencePreview({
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
