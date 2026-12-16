import { z } from 'zod';
import { MAX_MEMORY_CHARS } from './ai-memory-rules';

export const MEMORY_STATUSES = ['PENDING', 'CONFIRMED'] as const;

/** Tope de filas de una lectura de memorias: el modelo no necesita la lista entera. */
export const MEMORY_LIST_LIMIT = 200;

export const MEMORY_LIST_INPUT = z
  .object({
    moduleSlug: z
      .string()
      .optional()
      .describe(
        'Módulo del dato; vacío o sin campo lista también las generales.',
      ),
    status: z.enum(MEMORY_STATUSES).optional(),
  })
  .strict();

export const MEMORY_ID_INPUT = z
  .object({
    memoryId: z
      .string()
      .min(1)
      .max(512)
      .describe('Id de la memoria, de ai_memory_list.'),
  })
  .strict();

export const MEMORY_UPDATE_INPUT = z
  .object({
    memoryId: z
      .string()
      .min(1)
      .max(512)
      .describe('Id de la memoria, de ai_memory_list.'),
    content: z
      .string()
      .max(MAX_MEMORY_CHARS)
      .describe('Contenido nuevo del dato; queda confirmado.'),
  })
  .strict();
