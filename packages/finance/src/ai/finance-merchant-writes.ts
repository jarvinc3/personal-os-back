import { NotFoundException } from '@nestjs/common';
import {
  AiCapabilityError,
  defineAiAction,
  type AiActionHandler,
  type AiActionPreview,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import {
  MAX_MERCHANT_ALIASES,
  MAX_MERCHANT_ALIAS_LENGTH,
} from '../merchants/domain/merchant-aliases';
import type { MerchantMergeImpact } from '../merchants/application/merchants.service';
import { financeActionInput } from './finance-action-input';
import {
  ALWAYS_CONFIRM,
  REVERSIBLE_WRITE_CONFIRMATION,
} from './finance-ai-confirmation';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewCount,
} from './finance-ai-preview';
import {
  requireOwnedCategory,
  requireOwnedMerchant,
} from './finance-ai-targets';
import { asObject } from './finance-ai-views';

const NAME_MAX_CHARS = 120;
const DOMAIN_MAX_CHARS = 255;

const CREATE_INPUT = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(NAME_MAX_CHARS)
      .describe('Nombre del comercio tal como aparece en los movimientos.'),
    categoryId: z
      .string()
      .uuid()
      .describe('Categoría del comercio, de finance_category_list.')
      .optional(),
    domain: z
      .string()
      .trim()
      .min(1)
      .max(DOMAIN_MAX_CHARS)
      .describe(
        'Dominio de la marca para buscar su logo, por ejemplo uber.com.',
      )
      .optional(),
    aliases: z
      .array(z.string().trim().min(1).max(MAX_MERCHANT_ALIAS_LENGTH))
      .max(MAX_MERCHANT_ALIASES)
      .describe('Otros nombres con los que aparece el mismo comercio.')
      .optional(),
  })
  .strict();

const DISMISS_INPUT = z
  .object({
    merchantId: z
      .string()
      .uuid()
      .describe('Comercio, de finance_merchant_list.'),
    otherMerchantId: z
      .string()
      .uuid()
      .describe('El otro comercio del par que parece el mismo.'),
  })
  .strict();

const MERCHANT_RESULT_PROPERTIES: Record<string, JsonObject> = {
  merchantId: { type: 'string' },
  name: { type: 'string' },
  categoryId: { type: ['string', 'null'] },
  aliases: { type: 'array', items: { type: 'string' } },
};

const DISMISS_RESULT_PROPERTIES: Record<string, JsonObject> = {
  merchantId: { type: 'string' },
  otherMerchantId: { type: 'string' },
  dismissed: { type: 'boolean' },
};

/**
 * Crear un comercio se deshace mandándolo a la papelera, que guarda sus alias y
 * los movimientos que lo apuntaban. La acción es reversible y sigue
 * `ai.confirmBeforeActions`.
 */
export function merchantCreateDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_merchant_create',
    moduleSlug: 'finance',
    title: 'Crear un comercio',
    version: 1,
    description:
      'Crea un comercio con su nombre, categoría y otros nombres para reconocerlo en los movimientos. Úsala antes de descartar duplicados o cuando el usuario quiera agrupar sus gastos bajo un nombre propio.',
    input: financeActionInput(CREATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...MERCHANT_RESULT_PROPERTIES },
      required: Object.keys(MERCHANT_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    undo,
    undoCheck,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.merchantId !== 'string' ||
        typeof output.name !== 'string'
      ) {
        throw new Error('Finance merchant create output is invalid');
      }
      return output;
    },
  });
}

export function merchantDuplicateDismissDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_merchant_duplicate_dismiss',
    moduleSlug: 'finance',
    title: 'Descartar un duplicado de comercio',
    version: 1,
    description:
      'Marca un par de comercios como «no es duplicado» para que no vuelvan a sugerirse. Se deshace con el DELETE de la misma ruta y el par vuelve a mostrarse como duplicado posible.',
    input: financeActionInput(DISMISS_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...DISMISS_RESULT_PROPERTIES },
      required: Object.keys(DISMISS_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    undo,
    undoCheck,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.merchantId !== 'string' ||
        typeof output.otherMerchantId !== 'string'
      ) {
        throw new Error('Finance merchant duplicate output is invalid');
      }
      return output;
    },
  });
}

export async function executeMerchantCreate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = CREATE_INPUT.parse(args);
  if (input.categoryId) {
    await requireOwnedCategory({
      facade,
      userId,
      categoryId: input.categoryId,
    });
  }
  const created = await facade.createMerchant(userId, {
    name: input.name,
    ...(input.categoryId ? { categoryId: input.categoryId } : {}),
    ...(input.domain ? { domain: input.domain } : {}),
    ...(input.aliases ? { aliases: input.aliases } : {}),
  });
  return {
    merchantId: created.id,
    name: created.name,
    categoryId: created.categoryId,
    aliases: created.aliases,
  };
}

export async function executeMerchantDuplicateDismiss({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = DISMISS_INPUT.parse(args);
  await requireOwnedMerchant({ facade, userId, merchantId: input.merchantId });
  await requireOwnedMerchant({
    facade,
    userId,
    merchantId: input.otherMerchantId,
  });
  const dismissal = await facade.dismissMerchantDuplicate(
    userId,
    input.merchantId,
    input.otherMerchantId,
  );
  return {
    merchantId: input.merchantId,
    otherMerchantId: input.otherMerchantId,
    dismissed: dismissal.dismissed,
  };
}

type DismissedPair = { merchantId: string; otherMerchantId: string };

/** El comercio que creó la acción, guardado en su resultado. */
function createdMerchantId(input: AiActionUndoInput): string {
  const merchantId = input.appliedResult?.merchantId;
  if (typeof merchantId !== 'string' || !merchantId) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no merchant',
      {},
    );
  }
  return merchantId;
}

/** Deshacer solo procede mientras el comercio siga en la lista. */
export function merchantCreateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const merchantId = createdMerchantId(input);
    const merchant = await facade
      .getMerchant(ctx.userId, merchantId)
      .catch((error: unknown) => {
        if (error instanceof NotFoundException) {
          return null;
        }
        throw error;
      });
    return merchant ? null : 'UNDO_TARGET_MISSING';
  };
}

/** La inversa: el comercio cae en la papelera y se puede restaurar. */
export function merchantCreateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const merchantId = createdMerchantId(input);
    await facade.deleteMerchant(ctx.userId, merchantId);
    return { merchantId, deleted: true };
  };
}

function storedPair(input: AiActionUndoInput): DismissedPair {
  const merchantId =
    input.appliedResult?.merchantId ?? input.payload.merchantId;
  const otherMerchantId =
    input.appliedResult?.otherMerchantId ?? input.payload.otherMerchantId;
  if (typeof merchantId !== 'string' || typeof otherMerchantId !== 'string') {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no merchant pair',
      {},
    );
  }
  return { merchantId, otherMerchantId };
}

/** Deshacer solo procede si el par sigue descartado. */
export function merchantDuplicateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const pair = storedPair(input);
    const dismissed = await facade.dismissedMerchantPairs(ctx.userId);
    if (
      !dismissed.has(pair.merchantId) &&
      !dismissed.has(pair.otherMerchantId)
    ) {
      return 'UNDO_TARGET_MISSING';
    }
    return dismissed.get(pair.merchantId)?.has(pair.otherMerchantId)
      ? null
      : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa: el mismo par deja de estar descartado y se vuelve a sugerir. */
export function merchantDuplicateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const pair = storedPair(input);
    const dismissal = await facade.undoDismissMerchantDuplicate(
      ctx.userId,
      pair.merchantId,
      pair.otherMerchantId,
    );
    return {
      merchantId: pair.merchantId,
      otherMerchantId: pair.otherMerchantId,
      dismissed: dismissal.dismissed,
    };
  };
}

const MERGE_INPUT = z
  .object({
    merchantId: z
      .string()
      .uuid()
      .describe('Comercio que desaparece, de finance_merchant_list.'),
    targetId: z
      .string()
      .uuid()
      .describe('Comercio que queda, de finance_merchant_list.'),
  })
  .strict()
  .refine(
    (value) => value.merchantId !== value.targetId,
    'Los dos comercios de la fusión no pueden ser el mismo',
  );

const MERGE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  merchantId: { type: 'string' },
  targetId: { type: 'string' },
  targetName: { type: 'string' },
  movements: { type: 'number' },
};

/** Fusiona dos comercios: los movimientos pasan al que queda y el otro se borra. */
export function merchantMergeDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_merchant_merge',
    moduleSlug: 'finance',
    title: 'Fusionar dos comercios',
    version: 1,
    description:
      'Mueve los movimientos y los patrones del comercio de origen al de destino y borra el de origen. La marca y los alias del origen se suman al destino. No hay separación posterior, así que no se puede deshacer y siempre pide confirmación.',
    input: financeActionInput(MERGE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...MERGE_RESULT_PROPERTIES },
      required: Object.keys(MERGE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeMerchantMerge({ facade, ctx, args }),
    preview: (ctx, args) => previewMerchantMerge({ facade, ctx, args }),
  });
}

async function executeMerchantMerge({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = MERGE_INPUT.parse(args);
  const impact = await requireMergeImpact({ facade, ctx, input });
  await facade.mergeMerchants(ctx.userId, input.merchantId, input.targetId);
  return {
    merchantId: impact.sourceId,
    targetId: impact.targetId,
    targetName: impact.targetName,
    movements: impact.movements,
  };
}

async function previewMerchantMerge({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = MERGE_INPUT.parse(args);
  const impact = await requireMergeImpact({ facade, ctx, input });
  return financePreview({
    summary: `Se fusiona ${impact.sourceName} con ${impact.targetName}: ${previewCount(impact.movements, 'movimiento pasa', 'movimientos pasan')} al comercio que queda`,
    total: impact.movements + 2,
    examples: [
      { label: impact.sourceName, detail: 'comercio que se borra' },
      { label: impact.targetName, detail: 'comercio que queda' },
    ],
    warnings: [IRREVERSIBLE_WARNING],
  });
}

async function requireMergeImpact({
  facade,
  ctx,
  input,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  input: z.infer<typeof MERGE_INPUT>;
}): Promise<MerchantMergeImpact> {
  const impact = await facade.merchantMergeImpact(
    ctx.userId,
    input.merchantId,
    input.targetId,
  );
  if (!impact) {
    throw new AiCapabilityError(
      'MERCHANT_NOT_FOUND',
      'One of the merchants does not exist',
      { merchantId: input.merchantId, targetId: input.targetId },
    );
  }
  return impact;
}
