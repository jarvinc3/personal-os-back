import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  AiCapabilityError,
  defineAiAction,
  type AiActionPreview,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { normalizeDomain } from '@personal-os/logos';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { financeActionInput } from './finance-action-input';
import {
  ALWAYS_CONFIRM,
  REVERSIBLE_WRITE_CONFIRMATION,
} from './finance-ai-confirmation';
import { financePreview, IRREVERSIBLE_WARNING } from './finance-ai-preview';
import { withDomainNotFound } from './finance-ai-targets';
import { asObject } from './finance-ai-views';

const MAX_BRAND_RESULTS = 10;
const BRAND_QUERY_MAX_CHARS = 80;
const INSTITUTION_DOMAIN_MAX_CHARS = 253;
const MERCHANT_DOMAIN_MAX_CHARS = 255;
const SUBSCRIPTION_DOMAIN_MAX_CHARS = 160;

const BRAND_SEARCH_INPUT = z
  .object({
    query: z
      .string()
      .trim()
      .min(2)
      .max(BRAND_QUERY_MAX_CHARS)
      .describe('Nombre de la marca, por ejemplo Netflix o Uber.'),
  })
  .strict();

const INSTITUTION_LOGO_INPUT = z
  .object({
    institutionId: z
      .string()
      .uuid()
      .describe('Institución, de finance_institution_list.'),
    domain: logoDomainSchema(INSTITUTION_DOMAIN_MAX_CHARS),
  })
  .strict();

const MERCHANT_LOGO_INPUT = z
  .object({
    merchantId: z
      .string()
      .uuid()
      .describe('Comercio, de finance_merchant_list.'),
    domain: logoDomainSchema(MERCHANT_DOMAIN_MAX_CHARS),
  })
  .strict();

const SUBSCRIPTION_LOGO_INPUT = z
  .object({
    subscriptionId: z
      .string()
      .uuid()
      .describe('Suscripción, de finance_subscription_list.'),
    domain: logoDomainSchema(SUBSCRIPTION_DOMAIN_MAX_CHARS),
  })
  .strict();

const MERCHANT_LOGO_DELETE_INPUT = z
  .object({
    merchantId: z
      .string()
      .uuid()
      .describe('Comercio, de finance_merchant_list.'),
  })
  .strict();

const BRAND_PROPERTIES: Record<string, JsonObject> = {
  name: { type: 'string' },
  domain: { type: 'string' },
};

const LOGO_RESULT_PROPERTIES: Record<string, JsonObject> = {
  id: { type: 'string' },
  name: { type: 'string' },
  domain: { type: ['string', 'null'] },
  logoUrl: { type: ['string', 'null'] },
  previousDomain: { type: ['string', 'null'] },
};

const LOGO_DELETE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  id: { type: 'string' },
  name: { type: 'string' },
  domain: { type: ['string', 'null'] },
  logoUrl: { type: ['string', 'null'] },
};

export function brandSearchDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'brand_search',
    moduleSlug: 'finance',
    title: 'Buscar marcas para un logo',
    version: 1,
    description:
      'Busca marcas por nombre y devuelve hasta 10 coincidencias con su dominio. Usa el dominio encontrado en las herramientas de logo; si el usuario quiere subir un archivo propio, indícale que lo haga desde la web.',
    input: financeActionInput(BRAND_SEARCH_INPUT),
    outputSchema: {
      type: 'object',
      properties: {
        brands: {
          type: 'array',
          items: {
            type: 'object',
            properties: { ...BRAND_PROPERTIES },
            required: Object.keys(BRAND_PROPERTIES),
            additionalProperties: false,
          },
        },
      },
      required: ['brands'],
      additionalProperties: false,
    },
    effect: 'READ',
    handler: (ctx, args) => executeBrandSearch({ facade, args }),
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !Array.isArray(output.brands)) {
        throw new Error('Finance brand search output is invalid');
      }
      return output;
    },
  });
}

export function institutionLogoSetDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_institution_logo_set',
    moduleSlug: 'finance',
    title: 'Poner el logo de una institución',
    version: 1,
    description:
      'Cambia el logo de una institución propia por la marca de un dominio elegido en brand_search. Para subir una imagen propia, pide al usuario que lo haga desde la web.',
    input: financeActionInput(INSTITUTION_LOGO_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...LOGO_RESULT_PROPERTIES },
      required: Object.keys(LOGO_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler: (ctx, args) => executeInstitutionLogoSet({ facade, ctx, args }),
    preview: (ctx, args) => previewInstitutionLogoSet({ facade, ctx, args }),
    undo: institutionLogoUndo({ facade }),
    undoCheck: institutionLogoUndoCheck({ facade }),
    validateOutput: validateLogoResult,
  });
}

export function merchantLogoSetDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_merchant_logo_set',
    moduleSlug: 'finance',
    title: 'Poner el logo de un comercio',
    version: 1,
    description:
      'Cambia el logo de un comercio propio por la marca de un dominio elegido en brand_search. Para subir una imagen propia, pide al usuario que lo haga desde la web.',
    input: financeActionInput(MERCHANT_LOGO_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...LOGO_RESULT_PROPERTIES },
      required: Object.keys(LOGO_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler: (ctx, args) => executeMerchantLogoSet({ facade, ctx, args }),
    preview: (ctx, args) => previewMerchantLogoSet({ facade, ctx, args }),
    undo: merchantLogoUndo({ facade }),
    undoCheck: merchantLogoUndoCheck({ facade }),
    validateOutput: validateLogoResult,
  });
}

export function merchantLogoDeleteDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_merchant_logo_delete',
    moduleSlug: 'finance',
    title: 'Quitar el logo propio de un comercio',
    version: 1,
    description:
      'Quita el logo propio que se subió a un comercio y lo borra del almacenamiento. Si tiene una marca elegida, vuelve a mostrarse. No se puede deshacer, así que siempre pide confirmación.',
    input: financeActionInput(MERCHANT_LOGO_DELETE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...LOGO_DELETE_RESULT_PROPERTIES },
      required: Object.keys(LOGO_DELETE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeMerchantLogoDelete({ facade, ctx, args }),
    preview: (ctx, args) => previewMerchantLogoDelete({ facade, ctx, args }),
    validateOutput: validateLogoResultWithoutPrevious,
  });
}

export function subscriptionLogoSetDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_subscription_logo_set',
    moduleSlug: 'finance',
    title: 'Poner el logo de una suscripción',
    version: 1,
    description:
      'Cambia el logo de una suscripción propia por la marca de un dominio elegido en brand_search. Para subir una imagen propia, pide al usuario que lo haga desde la web.',
    input: financeActionInput(SUBSCRIPTION_LOGO_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...LOGO_RESULT_PROPERTIES },
      required: Object.keys(LOGO_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler: (ctx, args) => executeSubscriptionLogoSet({ facade, ctx, args }),
    preview: (ctx, args) => previewSubscriptionLogoSet({ facade, ctx, args }),
    undo: subscriptionLogoUndo({ facade }),
    undoCheck: subscriptionLogoUndoCheck({ facade }),
    validateOutput: validateLogoResult,
  });
}

function logoDomainSchema(maxChars: number) {
  return z
    .string()
    .trim()
    .min(1)
    .max(maxChars)
    .refine((value) => normalizeDomain(value) !== null, 'Dominio inválido')
    .describe('Dominio de la marca, de brand_search, por ejemplo netflix.com.');
}

async function executeBrandSearch({
  facade,
  args,
}: {
  facade: FinanceFacade;
  args: unknown;
}): Promise<JsonObject> {
  const input = BRAND_SEARCH_INPUT.parse(args);
  const hits = await facade.searchBrands(input.query);
  return {
    brands: hits.slice(0, MAX_BRAND_RESULTS).map((hit) => ({
      name: hit.name,
      domain: hit.domain,
    })),
  };
}

async function executeInstitutionLogoSet({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = INSTITUTION_LOGO_INPUT.parse(args);
  const current = await requireInstitution({
    facade,
    userId: ctx.userId,
    institutionId: input.institutionId,
  });
  const updated = await updateInstitutionLogo({
    facade,
    ctx,
    input,
  });
  return logoResult({
    id: updated.id,
    name: updated.name,
    domain: updated.domain,
    logoUrl: updated.logoUrl,
    previousDomain: current.domain,
  });
}

async function previewInstitutionLogoSet({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = INSTITUTION_LOGO_INPUT.parse(args);
  const current = await requireInstitution({
    facade,
    userId: ctx.userId,
    institutionId: input.institutionId,
  });
  return logoPreview({
    name: current.name,
    domain: normalizedDomain(input.domain),
  });
}

async function executeMerchantLogoSet({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = MERCHANT_LOGO_INPUT.parse(args);
  const current = await requireMerchant({
    facade,
    userId: ctx.userId,
    merchantId: input.merchantId,
  });
  const updated = await updateMerchantLogo({ facade, ctx, input });
  return logoResult({
    id: updated.id,
    name: updated.name,
    domain: updated.domain,
    logoUrl: updated.logoUrl,
    previousDomain: current.domain,
  });
}

async function previewMerchantLogoSet({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = MERCHANT_LOGO_INPUT.parse(args);
  const current = await requireMerchant({
    facade,
    userId: ctx.userId,
    merchantId: input.merchantId,
  });
  return logoPreview({
    name: current.name,
    domain: normalizedDomain(input.domain),
  });
}

async function executeSubscriptionLogoSet({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = SUBSCRIPTION_LOGO_INPUT.parse(args);
  const current = await requireSubscription({
    facade,
    userId: ctx.userId,
    subscriptionId: input.subscriptionId,
  });
  const updated = await updateSubscriptionLogo({ facade, ctx, input });
  return logoResult({
    id: updated.id,
    name: updated.name,
    domain: updated.domain,
    logoUrl: updated.logoUrl,
    previousDomain: current.domain,
  });
}

async function previewSubscriptionLogoSet({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = SUBSCRIPTION_LOGO_INPUT.parse(args);
  const current = await requireSubscription({
    facade,
    userId: ctx.userId,
    subscriptionId: input.subscriptionId,
  });
  return logoPreview({
    name: current.name,
    domain: normalizedDomain(input.domain),
  });
}

async function executeMerchantLogoDelete({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = MERCHANT_LOGO_DELETE_INPUT.parse(args);
  await requireMerchant({
    facade,
    userId: ctx.userId,
    merchantId: input.merchantId,
  });
  try {
    const updated = await facade.deleteMerchantLogo(
      ctx.userId,
      input.merchantId,
    );
    return logoDeleteResult(updated);
  } catch (error) {
    if (error instanceof NotFoundException) {
      throw new AiCapabilityError('MERCHANT_NOT_FOUND', 'Merchant not found', {
        merchantId: input.merchantId,
      });
    }
    throw error;
  }
}

async function previewMerchantLogoDelete({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = MERCHANT_LOGO_DELETE_INPUT.parse(args);
  const merchant = await requireMerchant({
    facade,
    userId: ctx.userId,
    merchantId: input.merchantId,
  });
  return financePreview({
    summary: `Se quita el logo propio de ${merchant.name}`,
    total: 1,
    examples: [
      {
        label: merchant.name,
        detail: merchant.logoUrl ?? 'Sin logo propio',
      },
    ],
    warnings: [IRREVERSIBLE_WARNING],
  });
}

function logoPreview({
  name,
  domain,
}: {
  name: string;
  domain: string;
}): AiActionPreview {
  return financePreview({
    summary: `Se cambia el logo de ${name} por la marca ${domain}`,
    total: 1,
    examples: [{ label: name, detail: `Marca ${domain}` }],
    warnings: [],
  });
}

function normalizedDomain(raw: string): string {
  const domain = normalizeDomain(raw);
  if (!domain) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The domain is invalid',
      {},
    );
  }
  return domain;
}

async function updateInstitutionLogo({
  facade,
  ctx,
  input,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  input: z.infer<typeof INSTITUTION_LOGO_INPUT>;
}) {
  try {
    return await facade.updateInstitution(ctx.userId, input.institutionId, {
      domain: normalizedDomain(input.domain),
    });
  } catch (error) {
    throw logoUpdateError(error, 'INSTITUTION_NOT_FOUND');
  }
}

async function updateMerchantLogo({
  facade,
  ctx,
  input,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  input: z.infer<typeof MERCHANT_LOGO_INPUT>;
}) {
  try {
    return await facade.updateMerchant(ctx.userId, input.merchantId, {
      domain: normalizedDomain(input.domain),
    });
  } catch (error) {
    throw logoUpdateError(error, 'MERCHANT_NOT_FOUND');
  }
}

async function updateSubscriptionLogo({
  facade,
  ctx,
  input,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  input: z.infer<typeof SUBSCRIPTION_LOGO_INPUT>;
}) {
  try {
    return await facade.updateSubscription(ctx.userId, input.subscriptionId, {
      domain: normalizedDomain(input.domain),
    });
  } catch (error) {
    throw logoUpdateError(error, 'SUBSCRIPTION_NOT_FOUND');
  }
}

function logoUpdateError(
  error: unknown,
  notFoundCode:
    'INSTITUTION_NOT_FOUND' | 'MERCHANT_NOT_FOUND' | 'SUBSCRIPTION_NOT_FOUND',
): unknown {
  if (error instanceof NotFoundException) {
    return new AiCapabilityError(notFoundCode, error.message, {});
  }
  if (error instanceof BadRequestException) {
    return new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      error.message,
      {},
    );
  }
  return error;
}

async function requireInstitution({
  facade,
  userId,
  institutionId,
}: {
  facade: FinanceFacade;
  userId: string;
  institutionId: string;
}) {
  const institution = await facade.lookupInstitution(userId, institutionId);
  if (!institution) {
    throw new AiCapabilityError(
      'INSTITUTION_NOT_FOUND',
      'Institution not found',
      { institutionId },
    );
  }
  return institution;
}

async function requireMerchant({
  facade,
  userId,
  merchantId,
}: {
  facade: FinanceFacade;
  userId: string;
  merchantId: string;
}) {
  return withDomainNotFound({
    code: 'MERCHANT_NOT_FOUND',
    run: () => facade.getMerchant(userId, merchantId),
  });
}

async function requireSubscription({
  facade,
  userId,
  subscriptionId,
}: {
  facade: FinanceFacade;
  userId: string;
  subscriptionId: string;
}) {
  return withDomainNotFound({
    code: 'SUBSCRIPTION_NOT_FOUND',
    run: () => facade.getSubscription(userId, subscriptionId),
  });
}

function logoResult({
  id,
  name,
  domain,
  logoUrl,
  previousDomain,
}: {
  id: string;
  name: string;
  domain: string | null;
  logoUrl: string | null;
  previousDomain: string | null;
}): JsonObject {
  return { id, name, domain, logoUrl, previousDomain };
}

function logoDeleteResult({
  id,
  name,
  domain,
  logoUrl,
}: {
  id: string;
  name: string;
  domain: string | null;
  logoUrl: string | null;
}): JsonObject {
  return { id, name, domain, logoUrl };
}

function validateLogoResult(value: unknown): JsonObject {
  const output = asObject(value);
  if (!output || typeof output.id !== 'string') {
    throw new Error('Finance logo output is invalid');
  }
  return output;
}

function validateLogoResultWithoutPrevious(value: unknown): JsonObject {
  const output = validateLogoResult(value);
  if (!('previousDomain' in output)) {
    return output;
  }
  throw new Error('Finance logo delete output is invalid');
}

function storedLogoUndo(input: AiActionUndoInput): {
  entityId: string;
  previousDomain: string | null;
} {
  const payload = asObject(input.payload);
  const applied = asObject(input.appliedResult);
  const previousDomain = applied?.previousDomain;
  const entityId =
    payload?.institutionId ?? payload?.merchantId ?? payload?.subscriptionId;
  if (
    typeof entityId !== 'string' ||
    (previousDomain !== null && typeof previousDomain !== 'string')
  ) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_OUTPUT',
      'The logo action has no previous domain',
      {},
    );
  }
  return { entityId, previousDomain };
}

export function institutionLogoUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedLogoUndo(input);
    const updated = await facade.updateInstitution(
      ctx.userId,
      stored.entityId,
      {
        domain: stored.previousDomain,
      },
    );
    return {
      id: updated.id,
      name: updated.name,
      domain: updated.domain,
      logoUrl: updated.logoUrl,
    };
  };
}

export function institutionLogoUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedLogoUndo(input);
    const current = await facade.lookupInstitution(ctx.userId, stored.entityId);
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asObject(input.appliedResult);
    return current.domain === applied?.domain ? null : 'UNDO_TARGET_CHANGED';
  };
}

export function merchantLogoUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedLogoUndo(input);
    const updated = await facade.updateMerchant(ctx.userId, stored.entityId, {
      domain: stored.previousDomain,
    });
    return {
      id: updated.id,
      name: updated.name,
      domain: updated.domain,
      logoUrl: updated.logoUrl,
    };
  };
}

export function merchantLogoUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedLogoUndo(input);
    const current = await facade
      .getMerchant(ctx.userId, stored.entityId)
      .catch((error: unknown) => {
        if (error instanceof NotFoundException) {
          return null;
        }
        throw error;
      });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asObject(input.appliedResult);
    return current.domain === applied?.domain ? null : 'UNDO_TARGET_CHANGED';
  };
}

export function subscriptionLogoUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedLogoUndo(input);
    const updated = await facade.updateSubscription(
      ctx.userId,
      stored.entityId,
      { domain: stored.previousDomain ?? '' },
    );
    return {
      id: updated.id,
      name: updated.name,
      domain: updated.domain,
      logoUrl: updated.logoUrl,
    };
  };
}

export function subscriptionLogoUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedLogoUndo(input);
    const current = await facade
      .getSubscription(ctx.userId, stored.entityId)
      .catch((error: unknown) => {
        if (error instanceof NotFoundException) {
          return null;
        }
        throw error;
      });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asObject(input.appliedResult);
    return current.domain === applied?.domain ? null : 'UNDO_TARGET_CHANGED';
  };
}
