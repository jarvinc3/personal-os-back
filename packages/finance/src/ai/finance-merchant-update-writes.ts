import {
  AiCapabilityError,
  defineAiAction,
  type AiActionHandler,
  type AiActionPreview,
  type AiActionPreviewHandler,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import {
  MAX_MERCHANT_ALIASES,
  MAX_MERCHANT_ALIAS_LENGTH,
} from '../merchants/domain/merchant-aliases';
import type { UpdateMerchantDto } from '../merchants/presentation/dto/update-merchant.dto';
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
import { runFinanceMutation } from './finance-ai-errors';
import { financePreview } from './finance-ai-preview';
import { requireOwnedMerchant } from './finance-ai-targets';
import { asObject } from './finance-ai-views';

const NAME_MAX_CHARS = 120;
const DOMAIN_MAX_CHARS = 255;

const MERCHANT_FIELDS = ['name', 'categoryId', 'aliases', 'domain'] as const;
type MerchantField = (typeof MERCHANT_FIELDS)[number];

type MerchantView = Awaited<ReturnType<FinanceFacade['getMerchant']>>;

const UPDATE_INPUT = z
  .object({
    merchantId: z
      .string()
      .uuid()
      .describe('Comercio a editar, de finance_merchant_list.'),
    name: z
      .string()
      .max(NAME_MAX_CHARS)
      .describe('Nombre nuevo del comercio.')
      .optional(),
    categoryId: z
      .string()
      .uuid()
      .nullable()
      .describe('Categoría del comercio; null la quita.')
      .optional(),
    aliases: z
      .array(z.string().max(MAX_MERCHANT_ALIAS_LENGTH))
      .max(MAX_MERCHANT_ALIASES)
      .describe('Lista completa de alias, que reemplaza la actual.')
      .optional(),
    domain: z
      .string()
      .max(DOMAIN_MAX_CHARS)
      .nullable()
      .describe('Dominio de la marca para el logo; null lo quita.')
      .optional(),
  })
  .strict();

const RESTORE_INPUT = z
  .object({
    merchantId: z
      .string()
      .uuid()
      .describe('Comercio del par, de finance_merchant_list.'),
    otherMerchantId: z
      .string()
      .uuid()
      .describe('El otro comercio del par que se había descartado.'),
  })
  .strict();

const UPDATE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  merchantId: { type: 'string' },
  name: { type: 'string' },
  categoryId: { type: ['string', 'null'] },
  domain: { type: ['string', 'null'] },
  aliases: { type: 'array', items: { type: 'string' } },
  changed: { type: 'array', items: { type: 'string' } },
};

const PREVIOUS_PROPERTIES: Record<string, JsonObject> = {
  name: { type: 'string' },
  categoryId: { type: ['string', 'null'] },
  aliases: { type: 'array', items: { type: 'string' } },
  domain: { type: ['string', 'null'] },
};

const RESTORE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  merchantId: { type: 'string' },
  otherMerchantId: { type: 'string' },
  dismissed: { type: 'boolean' },
};

export function merchantUpdateDefinition({
  handler,
  preview,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  preview: AiActionPreviewHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_merchant_update',
    moduleSlug: 'finance',
    title: 'Editar un comercio',
    version: 1,
    description:
      'Cambia el nombre, la categoría, los alias o el dominio de un comercio propio. Se deshace devolviendo los valores anteriores, si nadie los cambió después.',
    input: financeActionInput(UPDATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        ...UPDATE_RESULT_PROPERTIES,
        previous: {
          type: 'object',
          properties: { ...PREVIOUS_PROPERTIES },
          required: Object.keys(PREVIOUS_PROPERTIES),
          additionalProperties: false,
        },
      },
      required: [...Object.keys(UPDATE_RESULT_PROPERTIES), 'previous'],
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    preview,
    undo,
    undoCheck,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.merchantId !== 'string' ||
        typeof output.name !== 'string' ||
        !Array.isArray(output.changed) ||
        !asObject(output.previous)
      ) {
        throw new Error('Finance merchant update output is invalid');
      }
      return output;
    },
  });
}

export function merchantDuplicateRestoreDefinition({
  handler,
  preview,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  preview: AiActionPreviewHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_merchant_duplicate_restore',
    moduleSlug: 'finance',
    title: 'Recuperar un duplicado descartado',
    version: 1,
    description:
      'Revierte el descarte de un par de comercios para que vuelvan a mostrarse como posible duplicado. Se deshace descartándolo otra vez.',
    input: financeActionInput(RESTORE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...RESTORE_RESULT_PROPERTIES },
      required: Object.keys(RESTORE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    preview,
    undo,
    undoCheck,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.merchantId !== 'string' ||
        typeof output.otherMerchantId !== 'string'
      ) {
        throw new Error('Finance merchant duplicate restore is invalid');
      }
      return output;
    },
  });
}

function changedMerchantFields(
  input: z.infer<typeof UPDATE_INPUT>,
): MerchantField[] {
  return MERCHANT_FIELDS.filter((field) => input[field] !== undefined);
}

function merchantPreviousValues(merchant: MerchantView): JsonObject {
  return {
    name: merchant.name,
    categoryId: merchant.categoryId,
    aliases: [...merchant.aliases],
    domain: merchant.domain,
  };
}

export async function executeMerchantUpdate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPDATE_INPUT.parse(args);
  const current = await requireOwnedMerchant({
    facade,
    userId,
    merchantId: input.merchantId,
  });
  const changed = changedMerchantFields(input);
  const command: UpdateMerchantDto = {};
  for (const field of changed) {
    command[field] = input[field] as never;
  }
  const updated = await runFinanceMutation({
    notFoundCode: 'MERCHANT_NOT_FOUND',
    run: () => facade.updateMerchant(userId, input.merchantId, command),
  });
  return {
    merchantId: updated.id,
    name: updated.name,
    categoryId: updated.categoryId,
    domain: updated.domain,
    aliases: [...updated.aliases],
    changed: [...changed],
    previous: merchantPreviousValues(current),
  };
}

export async function previewMerchantUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = UPDATE_INPUT.parse(args);
  const merchant = await requireOwnedMerchant({
    facade,
    userId: ctx.userId,
    merchantId: input.merchantId,
  });
  const changed = changedMerchantFields(input);
  return financePreview({
    summary:
      changed.length > 0
        ? `Se actualiza el comercio ${merchant.name}: ${changed.join(', ')}`
        : `Se revisa el comercio ${merchant.name} sin cambios`,
    total: 1,
    examples: [{ label: merchant.name, detail: merchant.id }],
    warnings: [],
  });
}

function storedMerchantUpdate(input: AiActionUndoInput): {
  merchantId: string;
  changed: MerchantField[];
  previous: Record<string, unknown> | null;
} {
  const merchantId = input.payload.merchantId;
  const applied = input.appliedResult ?? input.payload;
  const changed = applied.changed;
  if (typeof merchantId !== 'string' || !Array.isArray(changed)) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no merchant changes',
      {},
    );
  }
  return {
    merchantId,
    changed: changed.filter((field): field is MerchantField =>
      MERCHANT_FIELDS.includes(field as MerchantField),
    ),
    previous: asObject(applied.previous),
  };
}

function sameMerchantField(
  current: MerchantView,
  field: MerchantField,
  applied: JsonObject,
): boolean {
  if (field === 'aliases') {
    const aliases = applied.aliases;
    if (!Array.isArray(aliases)) {
      return false;
    }
    return (
      current.aliases.length === aliases.length &&
      current.aliases.every((alias, index) => alias === aliases[index])
    );
  }
  return current[field] === applied[field];
}

export function merchantUpdateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedMerchantUpdate(input);
    const current = await facade
      .getMerchant(ctx.userId, stored.merchantId)
      .catch((error: unknown) => {
        if (error instanceof NotFoundException) {
          return null;
        }
        throw error;
      });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asObject(input.appliedResult) ?? {};
    const untouched = stored.changed.every((field) =>
      sameMerchantField(current, field, applied),
    );
    return untouched ? null : 'UNDO_TARGET_CHANGED';
  };
}

export function merchantUpdateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedMerchantUpdate(input);
    if (!stored.previous) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        'The stored action has no previous merchant values',
        {},
      );
    }
    const command: UpdateMerchantDto = {};
    for (const field of stored.changed) {
      command[field] = stored.previous[field] as never;
    }
    await runFinanceMutation({
      notFoundCode: 'MERCHANT_NOT_FOUND',
      run: () => facade.updateMerchant(ctx.userId, stored.merchantId, command),
    });
    return { merchantId: stored.merchantId, restored: [...stored.changed] };
  };
}

export async function executeMerchantDuplicateRestore({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = RESTORE_INPUT.parse(args);
  await requireOwnedMerchant({
    facade,
    userId,
    merchantId: input.merchantId,
  });
  await requireOwnedMerchant({
    facade,
    userId,
    merchantId: input.otherMerchantId,
  });
  const restored = await runFinanceMutation({
    notFoundCode: 'MERCHANT_DUPLICATE_NOT_FOUND',
    run: () =>
      facade.undoDismissMerchantDuplicate(
        userId,
        input.merchantId,
        input.otherMerchantId,
      ),
  });
  return {
    merchantId: input.merchantId,
    otherMerchantId: input.otherMerchantId,
    dismissed: restored.dismissed,
  };
}

export async function previewMerchantDuplicateRestore({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = RESTORE_INPUT.parse(args);
  const [merchant, other] = await Promise.all([
    requireOwnedMerchant({
      facade,
      userId: ctx.userId,
      merchantId: input.merchantId,
    }),
    requireOwnedMerchant({
      facade,
      userId: ctx.userId,
      merchantId: input.otherMerchantId,
    }),
  ]);
  return financePreview({
    summary: `Se recupera el par ${merchant.name} y ${other.name} como posible duplicado`,
    total: 2,
    examples: [
      { label: merchant.name, detail: 'vuelve a mostrarse como duplicado' },
      { label: other.name, detail: 'vuelve a mostrarse como duplicado' },
    ],
    warnings: [],
  });
}

function storedDuplicatePair(input: AiActionUndoInput): {
  merchantId: string;
  otherMerchantId: string;
} {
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

export function merchantDuplicateRestoreUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const pair = storedDuplicatePair(input);
    const dismissed = await facade.dismissedMerchantPairs(ctx.userId);
    const stillDismissed =
      dismissed.get(pair.merchantId)?.has(pair.otherMerchantId) === true;
    return stillDismissed ? 'UNDO_TARGET_CHANGED' : null;
  };
}

export function merchantDuplicateRestoreUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const pair = storedDuplicatePair(input);
    const dismissal = await runFinanceMutation({
      notFoundCode: 'MERCHANT_DUPLICATE_NOT_FOUND',
      run: () =>
        facade.dismissMerchantDuplicate(
          ctx.userId,
          pair.merchantId,
          pair.otherMerchantId,
        ),
    });
    return {
      merchantId: pair.merchantId,
      otherMerchantId: pair.otherMerchantId,
      dismissed: dismissal.dismissed,
    };
  };
}
