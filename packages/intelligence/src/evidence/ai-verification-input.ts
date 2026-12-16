import { AiCapabilityError } from '@personal-os/contracts';
import { isISO4217CurrencyCode, isISO8601 } from 'class-validator';
import { z } from 'zod';
import {
  HUMAN_VERIFICATION_SELECTION_MAX_MESSAGES,
  HUMAN_VERIFICATION_VERDICTS,
  REVIEW_GROUP_VERDICTS,
  SEMANTIC_ROUTES,
  SEMANTIC_TYPES,
  SUGGESTED_TRANSACTION_DATE_SOURCES,
  TRANSACTION_DIRECTIONS,
  TRANSACTION_KINDS,
  TRANSACTION_MOVEMENT_CLASSES,
} from './human-verification.constants';

/** Tope de correos que una sola acción de verificación en lote acepta. */
export const VERIFICATION_BATCH_MAX_MESSAGES =
  HUMAN_VERIFICATION_SELECTION_MAX_MESSAGES;

const ISO_DATE_TIME = z
  .string()
  .refine((value) => isISO8601(value, { strict: true }), {
    message: 'La fecha no es ISO 8601 válida',
  })
  .describe('Fecha ISO 8601, por ejemplo 2026-11-10T12:00:00.000Z.');

const CURRENCY = z
  .string()
  .refine((value) => isISO4217CurrencyCode(value), {
    message: 'La moneda no es un código ISO 4217 válido',
  })
  .describe('Moneda ISO 4217 de tres letras, por ejemplo DOP.');

const LAST_FOUR = z
  .string()
  .regex(/^\d{4}$/, 'Deben ser exactamente cuatro dígitos')
  .describe('Cuatro dígitos.');

export const HUMAN_VERIFICATION_TRANSACTION_INPUT = z
  .object({
    kind: z.enum(TRANSACTION_KINDS).optional(),
    amount: z.number().finite().positive().optional(),
    currency: CURRENCY.optional(),
    transactionDate: ISO_DATE_TIME.optional(),
    suggestedTransactionDate: ISO_DATE_TIME.optional(),
    suggestedTransactionDateSource: z
      .enum(SUGGESTED_TRANSACTION_DATE_SOURCES)
      .optional(),
    direction: z.enum(TRANSACTION_DIRECTIONS).optional(),
    merchant: z.string().max(255).optional(),
    bankReference: z.string().max(255).optional(),
    last4: LAST_FOUR.optional(),
    accountNumberLast4: LAST_FOUR.optional(),
    movementClass: z.enum(TRANSACTION_MOVEMENT_CLASSES).optional(),
    reverseOfBankReference: z.string().min(1).max(120).optional(),
    reverseOfEmailMessageId: z.string().min(1).max(512).optional(),
  })
  .strict();

const LABEL_FIELDS = {
  relevance: z.boolean().optional(),
  semanticType: z.enum(SEMANTIC_TYPES).optional(),
  routes: z
    .array(z.enum(SEMANTIC_ROUTES))
    .refine((routes) => new Set(routes).size === routes.length, {
      message: 'Las rutas no pueden repetirse',
    })
    .optional(),
  transaction: HUMAN_VERIFICATION_TRANSACTION_INPUT.optional(),
  notes: z.string().max(2_000).optional(),
};

export const HUMAN_VERIFICATION_INPUT = z
  .object({
    verdict: z.enum(HUMAN_VERIFICATION_VERDICTS),
    ...LABEL_FIELDS,
  })
  .strict();

export const MESSAGE_VERIFICATION_INPUT = z
  .object({
    messageId: z
      .string()
      .min(1)
      .max(512)
      .describe('Id del correo, tal como lo devuelve la cola de revisión.'),
    verdict: z.enum(HUMAN_VERIFICATION_VERDICTS),
    ...LABEL_FIELDS,
  })
  .strict();

export const REVIEW_GROUP_VERIFICATION_INPUT = z
  .object({
    fromAddress: z
      .string()
      .min(1)
      .max(320)
      .describe('Remitente exacto del grupo, por ejemplo avisos@banco.com.'),
    templateFingerprint: z
      .string()
      .max(128)
      .nullable()
      .optional()
      .describe(
        'Huella de la plantilla del grupo; null agrupa los correos del remitente sin huella.',
      ),
    verdict: z.enum(REVIEW_GROUP_VERDICTS),
    ...LABEL_FIELDS,
  })
  .strict();

export const REVIEW_SELECTION_VERIFICATION_INPUT = z
  .object({
    messageIds: z
      .array(z.string().min(1).max(512))
      .min(1)
      .refine((ids) => new Set(ids).size === ids.length, {
        message: 'Los correos no pueden repetirse',
      })
      .describe(
        `Ids de los correos a verificar, sin repetir; máximo ${VERIFICATION_BATCH_MAX_MESSAGES} por acción.`,
      ),
    verdict: z.enum(HUMAN_VERIFICATION_VERDICTS),
    ...LABEL_FIELDS,
  })
  .strict();

/** Rechaza un lote por encima del tope con un motivo en español. */
export function assertVerificationBatchSize(
  messageIds: readonly string[],
): void {
  if (messageIds.length <= VERIFICATION_BATCH_MAX_MESSAGES) {
    return;
  }
  throw new AiCapabilityError(
    'VERIFICATION_BATCH_TOO_LARGE',
    `Solo puedo verificar ${VERIFICATION_BATCH_MAX_MESSAGES} correos a la vez; dime cuáles quieres verificar o pide hacerlo en lotes de ${VERIFICATION_BATCH_MAX_MESSAGES}.`,
    { max: VERIFICATION_BATCH_MAX_MESSAGES },
  );
}

/** La etiqueta resultante de la verificación, en una línea legible. */
export function verificationLabelText(input: {
  verdict: string;
  relevance?: boolean;
  semanticType?: string;
  routes?: readonly string[];
  transaction?: { kind?: string };
}): string {
  if (input.verdict === 'REJECTED') {
    return 'Rechazado: no relevante, sin rutas';
  }
  const parts = [
    ...(input.relevance !== undefined
      ? [input.relevance ? 'relevante' : 'no relevante']
      : []),
    ...(input.semanticType ? [input.semanticType] : []),
    ...(input.routes
      ? [input.routes.length ? `rutas ${input.routes.join(', ')}` : 'sin rutas']
      : []),
    ...(input.transaction?.kind
      ? [`transacción ${input.transaction.kind}`]
      : []),
  ];
  const prefix = input.verdict === 'CORRECTED' ? 'Corregido' : 'Confirmado';
  return parts.length
    ? `${prefix}: ${parts.join(' · ')}`
    : `${prefix}: clasificación actual`;
}
