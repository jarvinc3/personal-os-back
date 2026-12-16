import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AiCapabilityError,
  type AiActionInput,
  type AiCapabilityErrorCode,
  type AiDomainErrorCode,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import { AI_EMAIL_MESSAGE_STATUS_FILTERS } from './ai-email-message-status';
import { EMAIL_MESSAGES_MAX_PAGE_SIZE } from './email-messages-pagination.constants';
import { MAX_DISCOVERY_LIMIT } from './email-product-proposals.constants';
import { DRY_RUN_SELECTION_LIMIT } from './email-sample-import.service';
import {
  GMAIL_IMPORT_PERIODS,
  GMAIL_SENDER_FILTER_PATTERN,
} from './gmail-import-scope';
import {
  SCOPED_BHD_SYNC_DEFAULT_MESSAGES,
  SCOPED_BHD_SYNC_MAX_MESSAGES,
} from './dto/sync-bhd-scope.dto';

export const USAGE_DEFAULT_DAYS = 7;
export const USAGE_MAX_DAYS = 30;

const PROPOSAL_STATUSES = [
  'PENDING',
  'APPROVING',
  'APPROVED',
  'DISCARDED',
] as const;

const ISO_DATE_STRING =
  /^\d{4}-\d{2}-\d{2}(?:[Tt ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

function isIsoDateString(value: string): boolean {
  return ISO_DATE_STRING.test(value) && !Number.isNaN(Date.parse(value));
}

const isoDateString = z
  .string()
  .refine(isIsoDateString, 'Fecha ISO 8601 inválida');

/** El mismo puente zod → JSON Schema de las acciones del agente. */
export function emailActionInput(schema: z.ZodType): AiActionInput {
  const jsonSchema = z.toJSONSchema(schema, {
    unrepresentable: 'any',
  }) as JsonObject;
  delete jsonSchema.$schema;
  return {
    jsonSchema,
    parse: (value: unknown) => schema.parse(value) as JsonObject,
  };
}

export const EMPTY_INPUT = z.object({}).strict();

export const MESSAGE_LIST_INPUT = z
  .object({
    q: z.string().trim().max(200).optional(),
    status: z.enum(AI_EMAIL_MESSAGE_STATUS_FILTERS).optional(),
    cursor: z.string().optional(),
    limit: z.number().int().min(1).max(EMAIL_MESSAGES_MAX_PAGE_SIZE).optional(),
  })
  .strict();

export const MESSAGE_GET_INPUT = z
  .object({
    messageId: z.string().min(1),
  })
  .strict();

const USAGE_OBJECT = z.object({ days: z.unknown().optional() }).strict();

export const USAGE_INPUT: AiActionInput = {
  jsonSchema: {
    type: 'object',
    properties: {
      days: {
        type: 'integer',
        minimum: 1,
        maximum: USAGE_MAX_DAYS,
        default: USAGE_DEFAULT_DAYS,
        description: 'Días UTC hacia atrás para resumir el uso de correo.',
      },
    },
    additionalProperties: false,
  },
  parse: (value: unknown) => ({
    days: normalizeUsageDays(USAGE_OBJECT.parse(value).days),
  }),
};

export const CONNECT_INPUT = z
  .object({
    period: z.enum(GMAIL_IMPORT_PERIODS).optional(),
    senderFilter: z
      .string()
      .max(120)
      .regex(GMAIL_SENDER_FILTER_PATTERN)
      .nullable()
      .optional(),
  })
  .strict();

export const PROPOSAL_LIST_INPUT = z
  .object({
    status: z.enum(PROPOSAL_STATUSES).optional(),
  })
  .strict();

export const PROPOSAL_UPDATE_INPUT = z
  .object({
    proposalId: z.string().min(1),
    name: z.string().max(120).optional(),
    accountType: z.enum(['CHECKING', 'SAVINGS', 'INVESTMENT']).optional(),
    cardType: z.enum(['CREDIT', 'DEBIT']).optional(),
    currency: z
      .string()
      .regex(/^[A-Za-z]{3}$/)
      .optional(),
    lastFour: z
      .string()
      .regex(/^\d{4}$/)
      .optional(),
    accountNumber: z
      .string()
      .max(48)
      .regex(/^[0-9\s-]{4,48}$/)
      .nullable()
      .optional(),
    network: z
      .enum(['VISA', 'MASTERCARD', 'AMEX', 'DISCOVER', 'OTHER'])
      .optional(),
    accountId: z.string().uuid().nullable().optional(),
    institutionName: z.string().max(120).optional(),
    institutionType: z
      .enum(['bank', 'credit_union', 'digital_wallet', 'broker', 'other'])
      .optional(),
    institutionDomain: z.string().max(253).nullable().optional(),
    institutionCountry: z
      .string()
      .regex(/^[A-Za-z]{2}$/)
      .optional(),
  })
  .strict();

export const PROPOSAL_APPROVE_INPUT = z
  .object({
    proposalId: z.string().min(1),
    productId: z.string().uuid().optional(),
  })
  .strict();

export const PROPOSAL_DISCARD_INPUT = z
  .object({
    proposalId: z.string().min(1),
  })
  .strict();

export const PROPOSAL_DISCOVER_INPUT = z
  .object({
    messageIds: z
      .array(z.string().uuid())
      .min(1)
      .max(MAX_DISCOVERY_LIMIT)
      .optional(),
    limit: z.number().int().min(1).max(MAX_DISCOVERY_LIMIT).optional(),
  })
  .strict();

export const SAMPLE_IMPORT_INPUT = z
  .object({
    dryRun: z.boolean(),
    selection: z
      .object({
        messageIds: z
          .array(z.string())
          .min(1)
          .max(DRY_RUN_SELECTION_LIMIT)
          .optional(),
        sender: z.string().max(200).optional(),
        dateFrom: isoDateString.optional(),
        dateTo: isoDateString.optional(),
      })
      .strict()
      .superRefine((selection, ctx) => {
        const hasIds = selection.messageIds !== undefined;
        const hasWindow =
          selection.sender !== undefined ||
          selection.dateFrom !== undefined ||
          selection.dateTo !== undefined;
        if (hasIds === hasWindow) {
          ctx.addIssue({
            code: 'custom',
            message:
              'Elige una sola forma de selección: ids o remitente con ventana de fechas',
          });
          return;
        }
        if (hasIds && selection.messageIds) {
          const ids = selection.messageIds
            .map((id) => id.trim())
            .filter((id) => id.length > 0);
          if (!ids.length) {
            ctx.addIssue({
              code: 'custom',
              message: 'La lista de correos está vacía',
            });
          }
          return;
        }
        if (!selection.sender?.trim()) {
          ctx.addIssue({
            code: 'custom',
            message: 'Falta el remitente o banco',
          });
        }
        if (!selection.dateFrom || !selection.dateTo) {
          ctx.addIssue({
            code: 'custom',
            message: 'Falta la ventana dateFrom/dateTo',
          });
          return;
        }
        if (Date.parse(selection.dateFrom) > Date.parse(selection.dateTo)) {
          ctx.addIssue({
            code: 'custom',
            message: 'dateFrom no puede ser posterior a dateTo',
          });
        }
      }),
  })
  .strict()
  .superRefine((value, ctx) => {
    const ids = value.selection.messageIds;
    if (!ids) {
      return;
    }
    const uniqueIds = new Set(
      ids.map((id) => id.trim()).filter((id) => id.length > 0),
    );
    const cap = value.dryRun ? DRY_RUN_SELECTION_LIMIT : 20;
    if (uniqueIds.size > cap) {
      ctx.addIssue({
        code: 'custom',
        message: `El máximo por corrida es ${cap} correos`,
      });
    }
  });

export const SAMPLE_IMPORT_STATUS_INPUT = z
  .object({
    jobId: z.string().min(1),
  })
  .strict();

export const SYNC_BHD_INPUT = z
  .object({
    dateFrom: isoDateString,
    dateTo: isoDateString,
    maxMessages: z
      .number()
      .int()
      .min(1)
      .max(SCOPED_BHD_SYNC_MAX_MESSAGES)
      .default(SCOPED_BHD_SYNC_DEFAULT_MESSAGES),
    pageToken: z.string().optional(),
  })
  .strict()
  .refine(
    (value) => Date.parse(value.dateFrom) <= Date.parse(value.dateTo),
    'dateFrom no puede ser posterior a dateTo',
  );

/** Misma normalización que `GET /intelligence/email/usage`: 1..30 o 7. */
export function normalizeUsageDays(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return USAGE_DEFAULT_DAYS;
  }
  return Math.min(parsed, USAGE_MAX_DAYS);
}

export function parseUsageDays(args: unknown): number {
  const parsed = USAGE_OBJECT.parse(args);
  return normalizeUsageDays(parsed.days);
}

type DomainRunInput<T> = {
  run: () => Promise<T>;
  notFoundCode?: AiDomainErrorCode;
  conflictCode?: AiCapabilityErrorCode;
};

/**
 * Publica los rechazos del mismo servicio que usa la ruta REST con el código
 * tipado de la capacidad, sin perder los mensajes en español.
 */
export async function runDomain<T>({
  run,
  notFoundCode = 'EMAIL_MESSAGE_NOT_FOUND',
  conflictCode = 'CAPABILITY_CONFLICT',
}: DomainRunInput<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AiCapabilityError) {
      throw error;
    }
    if (error instanceof NotFoundException) {
      throw new AiCapabilityError(notFoundCode, error.message, {
        code: notFoundCode,
      });
    }
    if (error instanceof ConflictException) {
      throw new AiCapabilityError(conflictCode, error.message, {
        code: conflictCode,
      });
    }
    if (error instanceof BadRequestException) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        error.message,
        { code: 'CAPABILITY_INVALID_ARGUMENTS' },
      );
    }
    if (error instanceof ServiceUnavailableException) {
      throw new AiCapabilityError('CAPABILITY_UNAVAILABLE', error.message, {
        code: 'CAPABILITY_UNAVAILABLE',
      });
    }
    throw error;
  }
}

export { PROPOSAL_STATUSES };
