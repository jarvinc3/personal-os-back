import {
  defineAiAction,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { intelligenceActionInput } from '../capabilities/ai-action-input';
import { AI_MODULE_SLUG } from '../capabilities/ai-module-availability';
import type { AiEvidenceService } from './ai-evidence.service';
import {
  executeMessageVerify,
  executeMessageVerifyBatch,
  executeReviewGroupList,
  executeReviewGroupVerify,
  executeReviewQueueList,
  previewMessageVerify,
  previewMessageVerifyBatch,
  previewReviewGroupVerify,
  type ReadEmailTextMasking,
} from './ai-review-execution';
import { REVIEW_GROUPS_INPUT, REVIEW_QUEUE_INPUT } from './ai-review-inputs';
import {
  MESSAGE_VERIFICATION_INPUT,
  REVIEW_GROUP_VERIFICATION_INPUT,
  REVIEW_SELECTION_VERIFICATION_INPUT,
  VERIFICATION_BATCH_MAX_MESSAGES,
} from './ai-verification-input';

const RESULT_PROPERTIES: Record<string, JsonObject> = {
  verified: { type: 'number' },
  holdoutExcluded: { type: 'number' },
  alreadyVerified: { type: 'number' },
  requeued: { type: 'number' },
};

function readOnlyDefinition({
  id,
  title,
  description,
  schema,
  handler,
}: {
  id: string;
  title: string;
  description: string;
  schema: import('zod').ZodType;
  handler: import('@personal-os/contracts').AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id,
    moduleSlug: AI_MODULE_SLUG,
    title,
    version: 1,
    description,
    input: intelligenceActionInput(schema),
    outputSchema: { type: 'object' },
    effect: 'READ',
    handler,
  });
}

function verificationDefinition({
  id,
  title,
  description,
  schema,
  handler,
  preview,
}: {
  id: string;
  title: string;
  description: string;
  schema: import('zod').ZodType;
  handler: import('@personal-os/contracts').AiActionHandler;
  preview: import('@personal-os/contracts').AiActionPreviewHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id,
    moduleSlug: AI_MODULE_SLUG,
    title,
    version: 1,
    description,
    input: intelligenceActionInput(schema),
    outputSchema: {
      type: 'object',
      properties: { ...RESULT_PROPERTIES },
      required: Object.keys(RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: 'ALWAYS',
    handler,
    preview,
  });
}

export function reviewQueueListDefinition({
  evidence,
  readMasking,
}: {
  evidence: AiEvidenceService;
  readMasking: ReadEmailTextMasking;
}): AiCapabilityDefinition {
  return readOnlyDefinition({
    id: 'ai_review_queue_list',
    title: 'Consultar la cola de revisión',
    description:
      'Lista los correos de tu cola de revisión con sus filtros combinables, hasta 50 por página y con cursor para la siguiente. Devuelve solo los campos mínimos para revisar y nunca crea una acción pendiente.',
    schema: REVIEW_QUEUE_INPUT,
    handler: (ctx, args) =>
      executeReviewQueueList({ evidence, ctx, args, readMasking }),
  });
}

export function reviewGroupListDefinition({
  evidence,
  readMasking,
}: {
  evidence: AiEvidenceService;
  readMasking: ReadEmailTextMasking;
}): AiCapabilityDefinition {
  return readOnlyDefinition({
    id: 'ai_review_group_list',
    title: 'Consultar los grupos de revisión',
    description:
      'Lista los grupos de revisión por remitente y plantilla con al menos un correo pendiente, ordenados por impacto y paginados. Devuelve solo los campos mínimos para elegir un grupo.',
    schema: REVIEW_GROUPS_INPUT,
    handler: (ctx, args) =>
      executeReviewGroupList({ evidence, ctx, args, readMasking }),
  });
}

export function reviewGroupVerifyDefinition({
  evidence,
  readMasking,
}: {
  evidence: AiEvidenceService;
  readMasking: ReadEmailTextMasking;
}): AiCapabilityDefinition {
  return verificationDefinition({
    id: 'ai_review_group_verify',
    title: 'Verificar un grupo de revisión',
    description:
      'Aplica CONFIRMED o CORRECTED a los correos pendientes de un grupo (remitente y plantilla). Enseña al conocimiento y reclasifica la plantilla; no toca los HOLDOUT ni los ya verificados. Siempre pide confirmación y no se puede deshacer.',
    schema: REVIEW_GROUP_VERIFICATION_INPUT,
    handler: (ctx, args) => executeReviewGroupVerify({ evidence, ctx, args }),
    preview: (ctx, args) =>
      previewReviewGroupVerify({ evidence, ctx, args, readMasking }),
  });
}

export function messageVerifyBatchDefinition({
  evidence,
  readMasking,
}: {
  evidence: AiEvidenceService;
  readMasking: ReadEmailTextMasking;
}): AiCapabilityDefinition {
  return verificationDefinition({
    id: 'ai_message_verify_batch',
    title: 'Verificar varios correos',
    description: `Verifica entre 1 y ${VERIFICATION_BATCH_MAX_MESSAGES} correos seleccionados con el mismo veredicto y etiquetas. Si hay más, se rechaza con un motivo en español para que preguntes cuáles verificar. Siempre pide confirmación y no se puede deshacer.`,
    schema: REVIEW_SELECTION_VERIFICATION_INPUT,
    handler: (ctx, args) => executeMessageVerifyBatch({ evidence, ctx, args }),
    preview: (ctx, args) =>
      previewMessageVerifyBatch({ evidence, ctx, args, readMasking }),
  });
}

export function messageVerifyDefinition({
  evidence,
  readMasking,
}: {
  evidence: AiEvidenceService;
  readMasking: ReadEmailTextMasking;
}): AiCapabilityDefinition {
  return verificationDefinition({
    id: 'ai_message_verify',
    title: 'Verificar un correo',
    description:
      'Registra CONFIRMED, CORRECTED o REJECTED para un correo propio con sus etiquetas y nota. Enseña al conocimiento y reclasifica la plantilla; siempre pide confirmación y no se puede deshacer.',
    schema: MESSAGE_VERIFICATION_INPUT,
    handler: (ctx, args) => executeMessageVerify({ evidence, ctx, args }),
    preview: (ctx, args) =>
      previewMessageVerify({ evidence, ctx, args, readMasking }),
  });
}
