import { NotFoundException } from '@nestjs/common';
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
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import type { CreateInstitutionDto } from '../catalog/presentation/dto/create-institution.dto';
import type { UpdateCategoryDto } from '../catalog/presentation/dto/update-category.dto';
import type { UpdateInstitutionDto } from '../catalog/presentation/dto/update-institution.dto';
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
import { runFinanceMutation } from './finance-ai-errors';
import { financePreview } from './finance-ai-preview';
import { requireOwnedCategory } from './finance-ai-targets';
import { asObject } from './finance-ai-views';

const CATEGORY_NAME_MAX_CHARS = 80;
const INSTITUTION_NAME_MAX_CHARS = 120;
const INSTITUTION_COLOR_MAX_CHARS = 20;
const INSTITUTION_COUNTRY_MAX_CHARS = 2;
const INSTITUTION_SHORT_NAME_MAX_CHARS = 40;
const INSTITUTION_DOMAIN_MAX_CHARS = 253;
const CATEGORY_TYPES = ['EXPENSE', 'INCOME'] as const;
const INSTITUTION_TYPES = [
  'bank',
  'credit_union',
  'digital_wallet',
  'broker',
  'cash',
  'other',
] as const;

const CATEGORY_FIELDS = ['name', 'icon', 'color', 'parentId', 'type'] as const;
type CategoryField = (typeof CATEGORY_FIELDS)[number];

const INSTITUTION_FIELDS = [
  'name',
  'color',
  'country',
  'type',
  'shortName',
  'sortOrder',
  'domain',
  'isActive',
] as const;
type InstitutionField = (typeof INSTITUTION_FIELDS)[number];

const UPDATE_CATEGORY_INPUT = z
  .object({
    categoryId: z
      .string()
      .uuid()
      .describe('Categoría a editar, de finance_category_list.'),
    name: z
      .string()
      .max(CATEGORY_NAME_MAX_CHARS)
      .describe('Nombre nuevo de la categoría.')
      .optional(),
    icon: z.string().describe('Icono de la categoría.').optional(),
    color: z.string().describe('Color de la categoría.').optional(),
    parentId: z
      .string()
      .uuid()
      .nullable()
      .describe('Categoría padre nueva; null la deja sin padre.')
      .optional(),
    type: z.enum(CATEGORY_TYPES).describe('EXPENSE o INCOME.').optional(),
  })
  .strict();

const CREATE_INSTITUTION_INPUT = z
  .object({
    name: z
      .string()
      .max(INSTITUTION_NAME_MAX_CHARS)
      .describe('Nombre de la institución, por ejemplo Banco Popular.'),
    color: z.string().max(INSTITUTION_COLOR_MAX_CHARS).optional(),
    country: z
      .string()
      .max(INSTITUTION_COUNTRY_MAX_CHARS)
      .describe('Código de país de dos letras; por defecto DO.')
      .optional(),
    type: z
      .enum(INSTITUTION_TYPES)
      .describe('bank, credit_union, digital_wallet, broker, cash u other.')
      .optional(),
    shortName: z
      .string()
      .max(INSTITUTION_SHORT_NAME_MAX_CHARS)
      .nullable()
      .optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    domain: z
      .string()
      .max(INSTITUTION_DOMAIN_MAX_CHARS)
      .nullable()
      .describe('Dominio de la marca para su logo, por ejemplo bhd.com.do.')
      .optional(),
  })
  .strict();

const UPDATE_INSTITUTION_INPUT = z
  .object({
    institutionId: z
      .string()
      .uuid()
      .describe('Institución a editar, de finance_institution_list.'),
    name: z.string().max(INSTITUTION_NAME_MAX_CHARS).optional(),
    color: z.string().max(INSTITUTION_COLOR_MAX_CHARS).optional(),
    country: z.string().max(INSTITUTION_COUNTRY_MAX_CHARS).optional(),
    type: z.enum(INSTITUTION_TYPES).optional(),
    shortName: z
      .string()
      .max(INSTITUTION_SHORT_NAME_MAX_CHARS)
      .nullable()
      .optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    domain: z.string().max(INSTITUTION_DOMAIN_MAX_CHARS).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

const CATEGORY_RESULT_PROPERTIES: Record<string, JsonObject> = {
  categoryId: { type: 'string' },
  name: { type: 'string' },
  type: { type: 'string' },
  parentId: { type: ['string', 'null'] },
  icon: { type: ['string', 'null'] },
  color: { type: ['string', 'null'] },
  isSystem: { type: 'boolean' },
};

const CATEGORY_PREVIOUS_PROPERTIES: Record<string, JsonObject> = {
  name: { type: 'string' },
  icon: { type: ['string', 'null'] },
  color: { type: ['string', 'null'] },
  parentId: { type: ['string', 'null'] },
  type: { type: 'string' },
};

const INSTITUTION_RESULT_PROPERTIES: Record<string, JsonObject> = {
  institutionId: { type: 'string' },
  name: { type: 'string' },
  type: { type: 'string' },
  shortName: { type: ['string', 'null'] },
  sortOrder: { type: 'number' },
  domain: { type: ['string', 'null'] },
  color: { type: ['string', 'null'] },
  logoUrl: { type: ['string', 'null'] },
  country: { type: 'string' },
  isActive: { type: 'boolean' },
  isSystem: { type: 'boolean' },
};

const INSTITUTION_PREVIOUS_PROPERTIES: Record<string, JsonObject> = {
  name: { type: 'string' },
  color: { type: ['string', 'null'] },
  country: { type: 'string' },
  type: { type: 'string' },
  shortName: { type: ['string', 'null'] },
  sortOrder: { type: 'number' },
  domain: { type: ['string', 'null'] },
  isActive: { type: 'boolean' },
};

type CategoryRow = Awaited<ReturnType<FinanceFacade['listCategories']>>[number];
type InstitutionView = Awaited<ReturnType<FinanceFacade['getInstitution']>>;

export function categoryUpdateDefinition({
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
    id: 'finance_category_update',
    moduleSlug: 'finance',
    title: 'Editar una categoría',
    version: 1,
    description:
      'Cambia el nombre, el icono, el color, la categoría padre o el tipo de una categoría propia. No edita las categorías del sistema. Se deshace devolviendo los valores anteriores, si nadie los cambió después.',
    input: financeActionInput(UPDATE_CATEGORY_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        ...CATEGORY_RESULT_PROPERTIES,
        changed: { type: 'array', items: { type: 'string' } },
        previous: {
          type: 'object',
          properties: { ...CATEGORY_PREVIOUS_PROPERTIES },
          required: Object.keys(CATEGORY_PREVIOUS_PROPERTIES),
          additionalProperties: false,
        },
      },
      required: [
        ...Object.keys(CATEGORY_RESULT_PROPERTIES),
        'changed',
        'previous',
      ],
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
        typeof output.categoryId !== 'string' ||
        typeof output.name !== 'string' ||
        !Array.isArray(output.changed) ||
        !asObject(output.previous)
      ) {
        throw new Error('Finance category update output is invalid');
      }
      return output;
    },
  });
}

export function institutionCreateDefinition({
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
    id: 'finance_institution_create',
    moduleSlug: 'finance',
    title: 'Crear una institución',
    version: 1,
    description:
      'Crea una institución propia, como un banco o una billetera digital, con su dominio de marca para el logo. Se deshace mandándola a la papelera.',
    input: financeActionInput(CREATE_INSTITUTION_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...INSTITUTION_RESULT_PROPERTIES },
      required: Object.keys(INSTITUTION_RESULT_PROPERTIES),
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
    validateOutput: validateInstitutionResult,
  });
}

export function institutionUpdateDefinition({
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
    id: 'finance_institution_update',
    moduleSlug: 'finance',
    title: 'Editar una institución',
    version: 1,
    description:
      'Cambia el nombre, el tipo, el país, el color, el nombre corto, el orden, el dominio de marca o el estado de una institución propia. La institución de sistema Efectivo no se edita. Se deshace devolviendo los valores anteriores, si nadie los cambió después.',
    input: financeActionInput(UPDATE_INSTITUTION_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        ...INSTITUTION_RESULT_PROPERTIES,
        changed: { type: 'array', items: { type: 'string' } },
        previous: {
          type: 'object',
          properties: { ...INSTITUTION_PREVIOUS_PROPERTIES },
          required: Object.keys(INSTITUTION_PREVIOUS_PROPERTIES),
          additionalProperties: false,
        },
      },
      required: [
        ...Object.keys(INSTITUTION_RESULT_PROPERTIES),
        'changed',
        'previous',
      ],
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
      const output = validateInstitutionResult(value);
      if (!Array.isArray(output.changed) || !asObject(output.previous)) {
        throw new Error('Finance institution update output is invalid');
      }
      return output;
    },
  });
}

function validateInstitutionResult(value: unknown): JsonObject {
  const output = asObject(value);
  if (
    !output ||
    typeof output.institutionId !== 'string' ||
    typeof output.name !== 'string'
  ) {
    throw new Error('Finance institution output is invalid');
  }
  return output;
}

function categoryResult(category: CategoryRow): JsonObject {
  return {
    categoryId: category.id,
    name: category.name,
    type: category.type,
    parentId: category.parentId,
    icon: category.icon,
    color: category.color,
    isSystem: category.isSystem,
  };
}

function changedCategoryFields(
  input: z.infer<typeof UPDATE_CATEGORY_INPUT>,
): CategoryField[] {
  return CATEGORY_FIELDS.filter((field) => input[field] !== undefined);
}

function previousCategoryValues(category: CategoryRow): JsonObject {
  return {
    name: category.name,
    icon: category.icon,
    color: category.color,
    parentId: category.parentId,
    type: category.type,
  };
}

export async function executeCategoryUpdate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPDATE_CATEGORY_INPUT.parse(args);
  const current = await requireOwnedCategory({
    facade,
    userId,
    categoryId: input.categoryId,
  });
  const changed = changedCategoryFields(input);
  const command: UpdateCategoryDto = {};
  for (const field of changed) {
    command[field] = input[field] as never;
  }
  const updated = await runFinanceMutation({
    notFoundCode: 'CATEGORY_NOT_FOUND',
    run: () => facade.updateCategory(userId, input.categoryId, command),
  });
  return {
    ...categoryResult(updated),
    changed: [...changed],
    previous: previousCategoryValues(current),
  };
}

export async function previewCategoryUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = UPDATE_CATEGORY_INPUT.parse(args);
  const category = await requireOwnedCategory({
    facade,
    userId: ctx.userId,
    categoryId: input.categoryId,
  });
  const changed = changedCategoryFields(input);
  return financePreview({
    summary:
      changed.length > 0
        ? `Se actualiza la categoría ${category.name}: ${changed.join(', ')}`
        : `Se revisa la categoría ${category.name} sin cambios`,
    total: 1,
    examples: [{ label: category.name, detail: category.type }],
    warnings: [],
  });
}

function storedCategoryUpdate(input: AiActionUndoInput): {
  categoryId: string;
  changed: CategoryField[];
  previous: Record<string, unknown> | null;
} {
  const categoryId = input.payload.categoryId;
  const applied = input.appliedResult ?? input.payload;
  const changed = applied.changed;
  if (typeof categoryId !== 'string' || !Array.isArray(changed)) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no category changes',
      {},
    );
  }
  return {
    categoryId,
    changed: changed.filter((field): field is CategoryField =>
      CATEGORY_FIELDS.includes(field as CategoryField),
    ),
    previous: asObject(applied.previous),
  };
}

export function categoryUpdateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedCategoryUpdate(input);
    const categories = await facade.listCategories(ctx.userId);
    const current = categories.find(
      (candidate) => candidate.id === stored.categoryId,
    );
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asObject(input.appliedResult) ?? {};
    const untouched = stored.changed.every(
      (field) => current[field] === applied[field],
    );
    return untouched ? null : 'UNDO_TARGET_CHANGED';
  };
}

export function categoryUpdateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedCategoryUpdate(input);
    if (!stored.previous) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        'The stored action has no previous category values',
        {},
      );
    }
    const command: UpdateCategoryDto = {};
    for (const field of stored.changed) {
      command[field] = stored.previous[field] as never;
    }
    await runFinanceMutation({
      notFoundCode: 'CATEGORY_NOT_FOUND',
      run: () => facade.updateCategory(ctx.userId, stored.categoryId, command),
    });
    return { categoryId: stored.categoryId, restored: [...stored.changed] };
  };
}

function institutionResult(institution: InstitutionView): JsonObject {
  return {
    institutionId: institution.id,
    name: institution.name,
    type: institution.type,
    shortName: institution.shortName,
    sortOrder: institution.sortOrder,
    domain: institution.domain,
    color: institution.color,
    logoUrl: institution.logoUrl,
    country: institution.country,
    isActive: institution.isActive,
    isSystem: institution.isSystem,
  };
}

function createInstitutionCommand(
  input: z.infer<typeof CREATE_INSTITUTION_INPUT>,
): CreateInstitutionDto {
  return {
    name: input.name,
    ...(input.color !== undefined ? { color: input.color } : {}),
    ...(input.country !== undefined ? { country: input.country } : {}),
    ...(input.type !== undefined ? { type: input.type } : {}),
    ...(input.shortName !== undefined ? { shortName: input.shortName } : {}),
    ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    ...(input.domain !== undefined ? { domain: input.domain } : {}),
  };
}

export function previewInstitutionCreate({
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = CREATE_INSTITUTION_INPUT.parse(args);
  return Promise.resolve(
    financePreview({
      summary: `Se crea la institución ${input.name}${input.domain ? ` con dominio ${input.domain}` : ''}`,
      total: 1,
      examples: [
        {
          label: input.name,
          detail: input.type ?? 'bank',
        },
      ],
      warnings: [],
    }),
  );
}

export async function executeInstitutionCreate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = CREATE_INSTITUTION_INPUT.parse(args);
  const created = await runFinanceMutation({
    notFoundCode: 'INSTITUTION_NOT_FOUND',
    run: () =>
      facade.createInstitution(userId, createInstitutionCommand(input)),
  });
  return institutionResult(created);
}

async function findInstitution({
  facade,
  userId,
  institutionId,
}: {
  facade: FinanceFacade;
  userId: string;
  institutionId: string;
}): Promise<InstitutionView | null> {
  return facade
    .getInstitution(userId, institutionId)
    .catch((error: unknown) => {
      if (error instanceof NotFoundException) {
        return null;
      }
      throw error;
    });
}

function createdInstitutionId(input: AiActionUndoInput): string {
  const institutionId =
    input.appliedResult?.institutionId ?? input.payload.institutionId;
  if (typeof institutionId === 'string' && institutionId) {
    return institutionId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no institutionId',
    {},
  );
}

export function institutionCreateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const institution = await findInstitution({
      facade,
      userId: ctx.userId,
      institutionId: createdInstitutionId(input),
    });
    return institution ? null : 'UNDO_TARGET_MISSING';
  };
}

export function institutionCreateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const institutionId = createdInstitutionId(input);
    await facade.deleteEntity(ctx.userId, {
      kind: 'institution',
      id: institutionId,
    });
    return { institutionId, deleted: true };
  };
}

function changedInstitutionFields(
  input: z.infer<typeof UPDATE_INSTITUTION_INPUT>,
): InstitutionField[] {
  return INSTITUTION_FIELDS.filter((field) => input[field] !== undefined);
}

function previousInstitutionValues(institution: InstitutionView): JsonObject {
  return {
    name: institution.name,
    color: institution.color,
    country: institution.country,
    type: institution.type,
    shortName: institution.shortName,
    sortOrder: institution.sortOrder,
    domain: institution.domain,
    isActive: institution.isActive,
  };
}

export async function executeInstitutionUpdate({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = UPDATE_INSTITUTION_INPUT.parse(args);
  const current = await findInstitutionOrFail({
    facade,
    userId,
    institutionId: input.institutionId,
  });
  const changed = changedInstitutionFields(input);
  const command: UpdateInstitutionDto = {};
  for (const field of changed) {
    command[field] = input[field] as never;
  }
  const updated = await runFinanceMutation({
    notFoundCode: 'INSTITUTION_NOT_FOUND',
    run: () => facade.updateInstitution(userId, input.institutionId, command),
  });
  return {
    ...institutionResult(updated),
    changed: [...changed],
    previous: previousInstitutionValues(current),
  };
}

async function findInstitutionOrFail({
  facade,
  userId,
  institutionId,
}: {
  facade: FinanceFacade;
  userId: string;
  institutionId: string;
}): Promise<InstitutionView> {
  return runFinanceMutation({
    notFoundCode: 'INSTITUTION_NOT_FOUND',
    run: () => facade.getInstitution(userId, institutionId),
  });
}

export async function previewInstitutionUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = UPDATE_INSTITUTION_INPUT.parse(args);
  const institution = await findInstitutionOrFail({
    facade,
    userId: ctx.userId,
    institutionId: input.institutionId,
  });
  const changed = changedInstitutionFields(input);
  return financePreview({
    summary:
      changed.length > 0
        ? `Se actualiza la institución ${institution.name}: ${changed.join(', ')}`
        : `Se revisa la institución ${institution.name} sin cambios`,
    total: 1,
    examples: [{ label: institution.name, detail: institution.country }],
    warnings: [],
  });
}

function storedInstitutionUpdate(input: AiActionUndoInput): {
  institutionId: string;
  changed: InstitutionField[];
  previous: Record<string, unknown> | null;
} {
  const institutionId = input.payload.institutionId;
  const applied = input.appliedResult ?? input.payload;
  const changed = applied.changed;
  if (typeof institutionId !== 'string' || !Array.isArray(changed)) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no institution changes',
      {},
    );
  }
  return {
    institutionId,
    changed: changed.filter((field): field is InstitutionField =>
      INSTITUTION_FIELDS.includes(field as InstitutionField),
    ),
    previous: asObject(applied.previous),
  };
}

export function institutionUpdateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedInstitutionUpdate(input);
    const current = await findInstitution({
      facade,
      userId: ctx.userId,
      institutionId: stored.institutionId,
    });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asObject(input.appliedResult) ?? {};
    const untouched = stored.changed.every(
      (field) => current[field] === applied[field],
    );
    return untouched ? null : 'UNDO_TARGET_CHANGED';
  };
}

export function institutionUpdateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedInstitutionUpdate(input);
    if (!stored.previous) {
      throw new AiCapabilityError(
        'CAPABILITY_INVALID_ARGUMENTS',
        'The stored action has no previous institution values',
        {},
      );
    }
    const command: UpdateInstitutionDto = {};
    for (const field of stored.changed) {
      command[field] = stored.previous[field] as never;
    }
    await runFinanceMutation({
      notFoundCode: 'INSTITUTION_NOT_FOUND',
      run: () =>
        facade.updateInstitution(ctx.userId, stored.institutionId, command),
    });
    return {
      institutionId: stored.institutionId,
      restored: [...stored.changed],
    };
  };
}
