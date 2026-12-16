import { z } from 'zod';

/** Tope de filas de las lecturas de detalle: una página acotada, no la tabla entera. */
export const DEFAULT_READ_PAGE = 20;
export const MAX_READ_PAGE = 50;

/** Campos comunes de las lecturas paginadas por cursor. */
export const READ_LIMIT_INPUT = z
  .number()
  .int()
  .min(1)
  .max(MAX_READ_PAGE)
  .describe('Filas que quieres ver como máximo.')
  .optional();

export const READ_CURSOR_INPUT = z
  .string()
  .min(1)
  .describe('Cursor opaco que devolvió la página anterior.')
  .optional();

/** La consulta que esperan los servicios paginados, con su página por defecto. */
export function readPageQuery(input: { limit?: number; cursor?: string }): {
  limit: number;
  cursor?: string;
} {
  return {
    limit: input.limit ?? DEFAULT_READ_PAGE,
    ...(input.cursor ? { cursor: input.cursor } : {}),
  };
}
