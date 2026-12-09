import {
  AI_ACTION_PREVIEW_EXAMPLE_LIMIT,
  type AiActionPreview,
  type AiActionPreviewExample,
} from '@personal-os/contracts';
import { digestOf } from './ai-action-argument-digest';

/**
 * Firma de lo que el usuario vio en la tarjeta. Se guarda con la propuesta y se
 * compara al confirmar: si el dominio cambió, la acción no se aplica.
 */
export function aiActionPreviewDigest(preview: AiActionPreview): string {
  return digestOf({
    summary: preview.summary,
    total: preview.total,
    examples: preview.examples,
    warnings: preview.warnings,
  });
}

/**
 * Una vista previa guardada se lee sin confiar en su forma: una fila de una
 * versión anterior que no la tenga se publica como nula, no rompe el historial.
 */
export function storedPreview(value: unknown): AiActionPreview | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const preview = value as Record<string, unknown>;
  if (
    typeof preview.summary !== 'string' ||
    preview.summary.trim() === '' ||
    typeof preview.total !== 'number' ||
    !Array.isArray(preview.examples) ||
    !Array.isArray(preview.warnings)
  ) {
    return null;
  }
  return {
    summary: preview.summary,
    total: preview.total,
    examples: preview.examples.flatMap(readExample),
    warnings: preview.warnings.filter(
      (warning): warning is string => typeof warning === 'string',
    ),
  };
}

function readExample(value: unknown): AiActionPreviewExample[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return [];
  }
  const example = value as Record<string, unknown>;
  if (typeof example.label !== 'string' || example.label.trim() === '') {
    return [];
  }
  return [
    typeof example.detail === 'string'
      ? { label: example.label, detail: example.detail }
      : { label: example.label },
  ];
}

/** Los ejemplos que se publican: el tope del contrato, nunca más. */
export function limitPreviewExamples(
  examples: readonly AiActionPreviewExample[],
): readonly AiActionPreviewExample[] {
  return examples.slice(0, AI_ACTION_PREVIEW_EXAMPLE_LIMIT);
}
