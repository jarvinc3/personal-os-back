import {
  AiCapabilityError,
  defineAiAction,
  type AiActionPreview,
  type AiCapabilityDefinition,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { normalizeCurrencyCode } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewMoney,
} from './finance-ai-preview';
import { requireOwnedCard } from './finance-ai-targets';

const DELETE_INPUT = z
  .object({
    cardId: z.string().uuid().describe('Tarjeta, de finance_card_list.'),
    currency: z
      .string()
      .regex(/^[A-Za-z]{3}$/)
      .describe('Moneda del saldo guardado que se borra, por ejemplo DOP.'),
  })
  .strict();

const DELETE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  cardId: { type: 'string' },
  currency: { type: 'string' },
  deleted: { type: 'boolean' },
};

type CardView = Awaited<ReturnType<FinanceFacade['listCards']>>[number];

/** Borra una moneda guardada de la tarjeta; no queda fila que recuperar. */
export function cardBalanceDeleteDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_card_balance_delete',
    moduleSlug: 'finance',
    title: 'Borrar una moneda guardada de la tarjeta',
    version: 1,
    description:
      'Borra el saldo guardado de una moneda de una tarjeta de crédito propia, con el mismo DELETE de la ruta REST. No se puede deshacer, así que siempre pide confirmación.',
    input: financeActionInput(DELETE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...DELETE_RESULT_PROPERTIES },
      required: Object.keys(DELETE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeCardBalanceDelete({ facade, ctx, args }),
    preview: (ctx, args) => previewCardBalanceDelete({ facade, ctx, args }),
  });
}

async function resolveCardBalance({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<{ card: CardView; currency: string; balance: string }> {
  const input = DELETE_INPUT.parse(args);
  const currency = normalizeCurrencyCode(input.currency);
  const card = await requireOwnedCard({
    facade,
    userId: ctx.userId,
    cardId: input.cardId,
  });
  if (card.type === 'DEBIT') {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'DEBIT cards use their linked account balance',
      { cardId: card.id },
    );
  }
  const row = card.balances.find(
    (candidate) => normalizeCurrencyCode(candidate.currency) === currency,
  );
  if (!row) {
    throw new AiCapabilityError(
      'CARD_BALANCE_NOT_FOUND',
      `Card ${card.id} has no saved balance in ${currency}`,
      { cardId: card.id, currency },
    );
  }
  return { card, currency, balance: row.balance };
}

async function previewCardBalanceDelete({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const { card, currency, balance } = await resolveCardBalance({
    facade,
    ctx,
    args,
  });
  return financePreview({
    summary: `Se borra el saldo en ${currency} de ${card.name} (${previewMoney(balance, currency)}); no se puede recuperar`,
    total: 1,
    examples: [
      {
        label: card.name,
        detail: `Saldo en ${currency}: ${previewMoney(balance, currency)} → eliminado`,
      },
    ],
    warnings: [IRREVERSIBLE_WARNING],
  });
}

async function executeCardBalanceDelete({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const { card, currency } = await resolveCardBalance({
    facade,
    ctx,
    args,
  });
  await facade.deleteCardBalance(ctx.userId, card.id, currency);
  return { cardId: card.id, currency, deleted: true };
}
