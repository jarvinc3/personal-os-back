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
import { financeActionInput } from './finance-action-input';
import {
  ALWAYS_CONFIRM,
  REVERSIBLE_WRITE_CONFIRMATION,
} from './finance-ai-confirmation';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewMoney,
} from './finance-ai-preview';
import {
  findSubscription,
  requireOwnedSubscription,
} from './finance-ai-targets';
import { asObject, moneyText } from './finance-ai-views';
import { toMoney } from '../shared/domain/money';

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const ACTIVE = 'ACTIVE';
const PAUSED = 'PAUSED';

const TARGET_INPUT = z
  .object({
    subscriptionId: z
      .string()
      .uuid()
      .describe('Suscripción, tal como la devuelve finance_subscription_list.'),
  })
  .strict();

const PAYMENT_INPUT = z
  .object({
    subscriptionId: z
      .string()
      .uuid()
      .describe('Suscripción, tal como la devuelve finance_subscription_list.'),
    amount: z
      .string()
      .regex(MONEY_PATTERN)
      .describe(
        'Importe pagado con dos decimales; si se omite, el importe de la suscripción.',
      )
      .optional(),
    currency: z
      .string()
      .regex(/^[A-Za-z]{3}$/)
      .describe('Moneda del pago; si se omite, la de la suscripción.')
      .optional(),
    paidAt: z.iso
      .date()
      .describe('Día del pago (AAAA-MM-DD); si se omite, hoy.')
      .optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.amount === undefined || toMoney(value.amount).greaterThan(0),
    'El importe debe ser mayor que cero',
  );

const SUBSCRIPTION_RESULT_PROPERTIES: Record<string, JsonObject> = {
  subscriptionId: { type: 'string' },
  name: { type: 'string' },
  status: { type: 'string' },
  amount: { type: 'string' },
  currency: { type: 'string' },
  nextBillingDate: { type: 'string' },
};

const PAYMENT_RESULT_PROPERTIES: Record<string, JsonObject> = {
  paymentId: { type: 'string' },
  subscriptionId: { type: 'string' },
  amount: { type: 'string' },
  currency: { type: 'string' },
  paidAt: { type: 'string' },
};

const DISMISS_RESULT_PROPERTIES: Record<string, JsonObject> = {
  dismissed: { type: 'number' },
};

export function subscriptionPauseDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_subscription_pause',
    moduleSlug: 'finance',
    title: 'Pausar una suscripción',
    version: 1,
    description:
      'Pausa una suscripción activa para que no se cobre en el próximo ciclo sin cancelarla. Se deshace reanudándola.',
    input: financeActionInput(TARGET_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...SUBSCRIPTION_RESULT_PROPERTIES },
      required: Object.keys(SUBSCRIPTION_RESULT_PROPERTIES),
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
        typeof output.subscriptionId !== 'string' ||
        typeof output.status !== 'string'
      ) {
        throw new Error('Finance subscription pause output is invalid');
      }
      return output;
    },
  });
}

export function subscriptionResumeDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_subscription_resume',
    moduleSlug: 'finance',
    title: 'Reanudar una suscripción',
    version: 1,
    description:
      'Reanuda una suscripción pausada y devuelve su próximo cobro a la fecha que le toca. Se deshace pausándola otra vez.',
    input: financeActionInput(TARGET_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...SUBSCRIPTION_RESULT_PROPERTIES },
      required: Object.keys(SUBSCRIPTION_RESULT_PROPERTIES),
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
        typeof output.subscriptionId !== 'string' ||
        typeof output.status !== 'string'
      ) {
        throw new Error('Finance subscription resume output is invalid');
      }
      return output;
    },
  });
}

/**
 * Las alertas descartadas se vuelven a generar con el próximo cobro, así que
 * deshacer no devuelve el estado anterior: la acción es reversible por dominio
 * y sigue la preferencia del usuario, pero el historial no ofrece deshacer
 * (decisión de Jarvin del 10 dic 2026, #639).
 */
export function subscriptionAlertDismissDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_subscription_alert_dismiss',
    moduleSlug: 'finance',
    title: 'Descartar las alertas de suscripciones',
    version: 1,
    description:
      'Descarta todas las alertas activas de suscripciones. Vuelven a generarse con el próximo cobro, así que no se deshacen desde el historial.',
    input: financeActionInput(z.object({}).strict()),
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
    undoOffered: false,
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || typeof output.dismissed !== 'number') {
        throw new Error('Finance subscription alert dismiss output is invalid');
      }
      return output;
    },
  });
}

export function subscriptionPaymentDefinition({
  handler,
}: {
  handler: AiActionHandler;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_subscription_payment_record',
    moduleSlug: 'finance',
    title: 'Registrar el pago de una suscripción',
    version: 1,
    description:
      'Registra el pago de una suscripción y adelanta su próximo cobro. Mueve dinero, siempre pide confirmación y no se puede deshacer.',
    input: financeActionInput(PAYMENT_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...PAYMENT_RESULT_PROPERTIES },
      required: Object.keys(PAYMENT_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler,
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.paymentId !== 'string' ||
        typeof output.amount !== 'string'
      ) {
        throw new Error('Finance subscription payment output is invalid');
      }
      return output;
    },
  });
}

export async function executeSubscriptionPause({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { subscriptionId } = TARGET_INPUT.parse(args);
  await requireOwnedSubscription({ facade, userId, subscriptionId });
  return subscriptionResult(
    await facade.pauseSubscription(userId, subscriptionId),
  );
}

export async function executeSubscriptionResume({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { subscriptionId } = TARGET_INPUT.parse(args);
  await requireOwnedSubscription({ facade, userId, subscriptionId });
  return subscriptionResult(
    await facade.resumeSubscription(userId, subscriptionId),
  );
}

export async function executeSubscriptionAlertDismiss({
  facade,
  userId,
}: {
  facade: FinanceFacade;
  userId: string;
}): Promise<JsonObject> {
  const dismissal = await facade.dismissAllSubscriptionAlerts(userId);
  return { dismissed: dismissal.dismissed };
}

export async function executeSubscriptionPayment({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = PAYMENT_INPUT.parse(args);
  const subscription = await requireOwnedSubscription({
    facade,
    userId,
    subscriptionId: input.subscriptionId,
  });
  const payment = await facade.confirmSubscriptionPayment(
    userId,
    subscription.id,
    {
      ...(input.amount ? { amount: Number(input.amount) } : {}),
      ...(input.currency ? { currency: input.currency.toUpperCase() } : {}),
      ...(input.paidAt ? { paidAt: `${input.paidAt}T00:00:00.000Z` } : {}),
    },
  );
  return {
    paymentId: payment.id,
    subscriptionId: subscription.id,
    amount: moneyText(payment.amount),
    currency: payment.currency,
    paidAt: payment.paidAt,
  };
}

function subscriptionResult(
  row: Awaited<ReturnType<FinanceFacade['pauseSubscription']>>,
): JsonObject {
  return {
    subscriptionId: row.id,
    name: row.name,
    status: row.status,
    amount: moneyText(row.amount),
    currency: row.currency,
    nextBillingDate: row.nextBillingDate,
  };
}

function appliedSubscriptionId({ payload }: AiActionUndoInput): string {
  const subscriptionId = payload.subscriptionId;
  if (typeof subscriptionId === 'string' && subscriptionId) {
    return subscriptionId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no subscriptionId',
    {},
  );
}

/**
 * Deshacer pausar solo procede si la suscripción sigue pausada; deshacer
 * reanudar, si sigue activa.
 */
function subscriptionUndoCheck({
  facade,
  expectedStatus,
}: {
  facade: FinanceFacade;
  expectedStatus: typeof ACTIVE | typeof PAUSED;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const subscriptionId = appliedSubscriptionId(input);
    const subscription = await findSubscription({
      facade,
      userId: ctx.userId,
      subscriptionId,
    });
    if (!subscription) {
      return 'UNDO_TARGET_MISSING';
    }
    return subscription.status === expectedStatus
      ? null
      : 'UNDO_TARGET_CHANGED';
  };
}

/** La inversa de pausar es reanudar, y la de reanudar, pausar. */
function subscriptionUndo({
  facade,
  action,
}: {
  facade: FinanceFacade;
  action: 'pause' | 'resume';
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const subscriptionId = appliedSubscriptionId(input);
    const row =
      action === 'pause'
        ? await facade.pauseSubscription(ctx.userId, subscriptionId)
        : await facade.resumeSubscription(ctx.userId, subscriptionId);
    return {
      subscriptionId: row.id,
      status: row.status,
      undone: true,
    };
  };
}

export function subscriptionPauseUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return subscriptionUndo({ facade, action: 'resume' });
}

export function subscriptionPauseUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return subscriptionUndoCheck({ facade, expectedStatus: PAUSED });
}

export function subscriptionResumeUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return subscriptionUndo({ facade, action: 'pause' });
}

export function subscriptionResumeUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return subscriptionUndoCheck({ facade, expectedStatus: ACTIVE });
}

/** Cancela una suscripción: deja de contar como gasto activo y no se reanuda. */
export function subscriptionCancelDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_subscription_cancel',
    moduleSlug: 'finance',
    title: 'Cancelar una suscripción',
    version: 1,
    description:
      'Cancela una suscripción y deja de contarla como gasto activo. No es lo mismo que pausarla: una cancelada no se reanuda. No se puede deshacer, así que siempre pide confirmación.',
    input: financeActionInput(TARGET_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...SUBSCRIPTION_RESULT_PROPERTIES },
      required: Object.keys(SUBSCRIPTION_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeSubscriptionCancel({ facade, ctx, args }),
    preview: (ctx, args) => previewSubscriptionCancel({ facade, ctx, args }),
  });
}

async function executeSubscriptionCancel({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = TARGET_INPUT.parse(args);
  const subscription = await requireOwnedSubscription({
    facade,
    userId: ctx.userId,
    subscriptionId: input.subscriptionId,
  });
  const cancelled = await facade.cancelSubscription(
    ctx.userId,
    subscription.id,
  );
  return subscriptionResult(cancelled);
}

async function previewSubscriptionCancel({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = TARGET_INPUT.parse(args);
  const subscription = await requireOwnedSubscription({
    facade,
    userId: ctx.userId,
    subscriptionId: input.subscriptionId,
  });
  return financePreview({
    summary: `Se cancela la suscripción ${subscription.name}: deja de contar como gasto y no se puede reanudar`,
    total: 1,
    examples: [
      {
        label: subscription.name,
        detail: `${previewMoney(subscription.amount, subscription.currency)} al mes`,
      },
    ],
    warnings: [IRREVERSIBLE_WARNING],
  });
}
