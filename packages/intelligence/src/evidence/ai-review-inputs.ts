import { z } from 'zod';
import {
  SEMANTIC_ROUTES,
  SEMANTIC_TYPES,
} from './human-verification.constants';
import {
  REVIEW_GROUPS_MAX_PAGE_SIZE,
  REVIEW_GROUPS_ORDERS,
} from './review-groups.constants';
import {
  REVIEW_QUEUE_ORDERS,
  REVIEW_QUEUE_PARTITIONS,
  REVIEW_QUEUE_STATUSES,
  type ReviewQueueStatus,
} from './review-queue.constants';
import { toReviewQueueStatusList } from './review-queue.util';

export const REVIEW_QUEUE_INPUT = z
  .object({
    semanticType: z.enum(SEMANTIC_TYPES).optional(),
    route: z.enum(SEMANTIC_ROUTES).optional(),
    confidenceMin: z.number().min(0).max(1).optional(),
    confidenceMax: z.number().min(0).max(1).optional(),
    uncertain: z.boolean().optional(),
    cursor: z.string().optional(),
    partition: z.enum(REVIEW_QUEUE_PARTITIONS).optional(),
    status: z
      .union([
        z.array(z.enum(REVIEW_QUEUE_STATUSES)).min(1),
        z.string().refine(
          (value) => {
            const list = toReviewQueueStatusList(value);
            return (
              Boolean(list?.length) &&
              list!.every((entry) =>
                (REVIEW_QUEUE_STATUSES as readonly string[]).includes(entry),
              )
            );
          },
          { message: 'Estado de revisión inválido' },
        ),
      ])
      .transform(
        (value) => toReviewQueueStatusList(value) as ReviewQueueStatus[],
      )
      .optional()
      .describe(
        'Estados a incluir como lista o separados por coma; sin filtro la cola devuelve solo PENDING.',
      ),
    fromAddress: z.string().trim().max(320).optional(),
    subject: z.string().trim().max(200).optional(),
    dateFrom: z.iso
      .date()
      .describe('Primer día recibido (AAAA-MM-DD), en la zona del usuario.')
      .optional(),
    dateTo: z.iso
      .date()
      .describe('Último día recibido (AAAA-MM-DD), en la zona del usuario.')
      .optional(),
    order: z.enum(REVIEW_QUEUE_ORDERS).optional(),
  })
  .strict();

export const REVIEW_GROUPS_INPUT = z
  .object({
    order: z.enum(REVIEW_GROUPS_ORDERS).optional(),
    page: z.number().int().min(1).optional(),
    pageSize: z
      .number()
      .int()
      .min(1)
      .max(REVIEW_GROUPS_MAX_PAGE_SIZE)
      .optional(),
  })
  .strict();
