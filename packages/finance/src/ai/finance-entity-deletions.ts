import {
  AiCapabilityError,
  defineAiAction,
  type AiActionPreview,
  type AiActionUndoCheckItem,
  type AiActionUndoBlock,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type AiDomainErrorCode,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import {
  DELETION_IMPACT_KIND,
  deletionImpactTotal,
  type DeletionImpact,
  type DeletionImpactKind,
} from '../shared/domain/deletion-impact';
import { recycleBinEntryKey } from '../shared/domain/recycle-bin';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import {
  financePreview,
  previewCount,
  previewList,
} from './finance-ai-preview';
import { asObject } from './finance-ai-views';

/** Lo que la tarjeta promete: el registro queda en la papelera, no se pierde. */
const RECYCLE_BIN_WARNING =
  'El registro y lo que depende de él quedan en la papelera 30 días, así que se pueden restaurar.';

type EntityDeletionSpec = {
  kind: DeletionImpactKind;
  capabilityId: string;
  /** El campo del esquema con el id de la entidad. */
  field: string;
  title: string;
  /** Cómo se llama el registro en la vista previa: «la cuenta». */
  noun: string;
};

const ENTITY_DELETIONS: readonly EntityDeletionSpec[] = [
  {
    kind: DELETION_IMPACT_KIND.account,
    capabilityId: 'finance_account_delete',
    field: 'accountId',
    title: 'Borrar una cuenta',
    noun: 'la cuenta',
  },
  {
    kind: DELETION_IMPACT_KIND.card,
    capabilityId: 'finance_card_delete',
    field: 'cardId',
    title: 'Borrar una tarjeta',
    noun: 'la tarjeta',
  },
  {
    kind: DELETION_IMPACT_KIND.institution,
    capabilityId: 'finance_institution_delete',
    field: 'institutionId',
    title: 'Borrar una institución',
    noun: 'la institución',
  },
  {
    kind: DELETION_IMPACT_KIND.loan,
    capabilityId: 'finance_loan_delete',
    field: 'loanId',
    title: 'Borrar un préstamo',
    noun: 'el préstamo',
  },
  {
    kind: DELETION_IMPACT_KIND.transaction,
    capabilityId: 'finance_transaction_delete',
    field: 'transactionId',
    title: 'Borrar un movimiento',
    noun: 'el movimiento',
  },
  {
    kind: DELETION_IMPACT_KIND.category,
    capabilityId: 'finance_category_delete',
    field: 'categoryId',
    title: 'Borrar una categoría',
    noun: 'la categoría',
  },
  {
    kind: DELETION_IMPACT_KIND.budget,
    capabilityId: 'finance_budget_delete',
    field: 'budgetId',
    title: 'Borrar un presupuesto',
    noun: 'el presupuesto',
  },
  {
    kind: DELETION_IMPACT_KIND.merchant,
    capabilityId: 'finance_merchant_delete',
    field: 'merchantId',
    title: 'Borrar un comercio',
    noun: 'el comercio',
  },
  {
    kind: DELETION_IMPACT_KIND.receivable,
    capabilityId: 'finance_receivable_delete',
    field: 'receivableId',
    title: 'Borrar un cobro',
    noun: 'el cobro',
  },
  {
    kind: DELETION_IMPACT_KIND.savingsGoal,
    capabilityId: 'finance_savings_goal_delete',
    field: 'savingsGoalId',
    title: 'Borrar una meta de ahorro',
    noun: 'la meta de ahorro',
  },
];

const DELETE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  kind: { type: 'string' },
  id: { type: 'string' },
  name: { type: 'string' },
  total: { type: 'number' },
};

/**
 * Las diez entidades de Finanzas que el agente borra a la papelera. Cada una
 * llama al mismo `DELETE` de la ruta REST, así que la cascada y las
 * validaciones son las del dominio, y su deshacer es el `restore` de siempre.
 */
export function entityDeleteDefinitions({
  facade,
}: {
  facade: FinanceFacade;
}): readonly AiCapabilityDefinition[] {
  return ENTITY_DELETIONS.map((spec) => definitionFor({ facade, spec }));
}

function definitionFor({
  facade,
  spec,
}: {
  facade: FinanceFacade;
  spec: EntityDeletionSpec;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: spec.capabilityId,
    moduleSlug: 'finance',
    title: spec.title,
    version: 1,
    description: `Borra ${spec.noun} y la guarda en la papelera con todo lo que depende de ella: movimientos, tarjetas de débito, cuotas o productos. Usa las mismas validaciones que la ruta REST. Se deshace restaurándola desde la papelera; siempre pide confirmación.`,
    input: deletionInput(spec),
    outputSchema: {
      type: 'object',
      properties: { ...DELETE_RESULT_PROPERTIES },
      required: Object.keys(DELETE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) =>
      executeEntityDelete({ facade, kind: spec.kind, ctx, args }),
    preview: (ctx, args) =>
      previewEntityDelete({ facade, kind: spec.kind, ctx, args }),
    undo: (ctx, input) =>
      restoreEntityDelete({ facade, kind: spec.kind, ctx, input }),
    undoCheck: async (ctx, input) => {
      const id = readEntityId({ args: input.payload, kind: spec.kind });
      const pending = await facade.pendingDeletions(ctx.userId, [
        { kind: spec.kind, id },
      ]);
      return pending.size > 0 ? null : 'UNDO_TARGET_MISSING';
    },
    undoCheckBatch: (ctx, items) =>
      pendingVerdicts({ facade, ctx, kind: spec.kind, items }),
  });
}

/** El esquema de una entrada con un solo id, con su texto para el modelo. */
function deletionInput(spec: EntityDeletionSpec) {
  const description = `Id de ${spec.noun}, tal como lo devuelve la lectura del módulo.`;
  return financeActionInput(
    z
      .object({ [spec.field]: z.string().uuid().describe(description) })
      .strict(),
  );
}

/** Una página del historial: una sola lectura de la papelera para el lote. */
async function pendingVerdicts({
  facade,
  ctx,
  kind,
  items,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  kind: DeletionImpactKind;
  items: readonly AiActionUndoCheckItem[];
}): Promise<ReadonlyMap<string, AiActionUndoBlock | null>> {
  const ids = items.map((item) =>
    readEntityId({ args: item.input.payload, kind }),
  );
  const pending = await facade.pendingDeletions(
    ctx.userId,
    ids.map((id) => ({ kind, id })),
  );
  return new Map(
    ids.map((id, index) => [
      items[index].actionId,
      pending.has(recycleBinEntryKey(kind, id)) ? null : 'UNDO_TARGET_MISSING',
    ]),
  );
}

async function previewEntityDelete({
  facade,
  kind,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  kind: DeletionImpactKind;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const { impact } = await resolveDeletion({ facade, ctx, kind, args });
  return deletionPreview(impact);
}

async function executeEntityDelete({
  facade,
  kind,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  kind: DeletionImpactKind;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const { id, impact } = await resolveDeletion({ facade, ctx, kind, args });
  await facade.deleteEntity(ctx.userId, { kind, id });
  return { kind, id, name: impact.name, total: deletionImpactTotal(impact) };
}

/** Deshace el borrado trayendo la entidad desde la papelera. */
async function restoreEntityDelete({
  facade,
  kind,
  ctx,
  input,
}: {
  facade: FinanceFacade;
  kind: DeletionImpactKind;
  ctx: AiExecutionContext;
  input: AiActionUndoInput;
}): Promise<JsonObject> {
  const id = readEntityId({ args: input.payload, kind });
  await facade.restoreEntity(ctx.userId, { kind, id });
  return { kind, id, restored: true };
}

/** La entidad pedida y lo que su borrado se lleva, con las reglas del lote. */
async function resolveDeletion({
  facade,
  ctx,
  kind,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  kind: DeletionImpactKind;
  args: unknown;
}): Promise<{ id: string; impact: DeletionImpact }> {
  const id = readEntityId({ args, kind });
  const impact = await facade.describeDeletion(ctx.userId, { kind, id });
  if (!impact) {
    throw notFound(kind, id);
  }
  if (kind === DELETION_IMPACT_KIND.transaction) {
    await assertLooseMovement({
      facade,
      userId: ctx.userId,
      transactionId: id,
    });
  }
  return { id, impact };
}

/**
 * Solo un movimiento suelto se borra por aquí: el `DELETE` de la ruta se lleva
 * la transferencia completa cuando el id es una de sus patas, y el usuario no
 * pidió borrar la transferencia (decisión de Jarvin del 9 dic 2026, #641).
 */
async function assertLooseMovement({
  facade,
  userId,
  transactionId,
}: {
  facade: FinanceFacade;
  userId: string;
  transactionId: string;
}): Promise<void> {
  const movement = await facade.getTransaction(userId, transactionId);
  if (!movement.transferGroupId) {
    return;
  }
  throw new AiCapabilityError(
    'TRANSACTION_NOT_DELETABLE',
    'A transfer movement is deleted with its transfer',
    { transactionId },
  );
}

/** Lo que la tarjeta muestra de un borrado, armado con el impacto real. */
export function deletionPreview(impact: DeletionImpact): AiActionPreview {
  return financePreview({
    summary: deletionSummary(impact),
    total: deletionImpactTotal(impact),
    examples: [
      { label: impact.name, detail: `borra ${impact.kind}` },
      ...impact.samples,
    ],
    warnings: [RECYCLE_BIN_WARNING],
  });
}

function deletionSummary(impact: DeletionImpact): string {
  const parts = dependentParts(impact);
  const head = `Se borra ${impact.name}`;
  return parts.length === 0
    ? `${head} y queda en la papelera`
    : `${head} con ${previewList(parts)}; todo queda en la papelera`;
}

/** Los dependientes que el borrado se lleva, en español. */
function dependentParts(impact: DeletionImpact): readonly string[] {
  const {
    accounts,
    cards,
    loans,
    transactions,
    installments,
    categories = 0,
    budgets = 0,
    budgetAlerts = 0,
    payments = 0,
    contributions = 0,
    aliases = 0,
    patterns = 0,
    dismissals = 0,
  } = impact.counts;
  return [
    ...(accounts > 0 ? [previewCount(accounts, 'cuenta', 'cuentas')] : []),
    ...(cards > 0 ? [previewCount(cards, 'tarjeta', 'tarjetas')] : []),
    ...(loans > 0 ? [previewCount(loans, 'préstamo', 'préstamos')] : []),
    ...(transactions > 0
      ? [previewCount(transactions, 'movimiento', 'movimientos')]
      : []),
    ...(installments > 0
      ? [previewCount(installments, 'cuota', 'cuotas')]
      : []),
    ...(categories > 0
      ? [previewCount(categories, 'categoría', 'categorías')]
      : []),
    ...(budgets > 0
      ? [previewCount(budgets, 'presupuesto', 'presupuestos')]
      : []),
    ...(budgetAlerts > 0
      ? [previewCount(budgetAlerts, 'alerta', 'alertas')]
      : []),
    ...(payments > 0 ? [previewCount(payments, 'pago', 'pagos')] : []),
    ...(contributions > 0
      ? [previewCount(contributions, 'aporte', 'aportes')]
      : []),
    ...(aliases > 0 ? [previewCount(aliases, 'alias', 'alias')] : []),
    ...(patterns > 0 ? [previewCount(patterns, 'patrón', 'patrones')] : []),
    ...(dismissals > 0
      ? [previewCount(dismissals, 'par descartado', 'pares descartados')]
      : []),
  ];
}

/** El id del campo propio de la entidad, ya validado por el esquema. */
export function readEntityId({
  args,
  kind,
}: {
  args: unknown;
  kind: DeletionImpactKind;
}): string {
  const spec = ENTITY_DELETIONS.find((candidate) => candidate.kind === kind);
  const parsed = asObject(args);
  const value = parsed && spec ? parsed[spec.field] : undefined;
  if (typeof value !== 'string') {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      `The deletion of ${kind} needs its id`,
      { kind },
    );
  }
  return value;
}

/** El código con el que el dominio publica que la entidad no existe. */
const NOT_FOUND_CODE: Record<DeletionImpactKind, AiDomainErrorCode> = {
  [DELETION_IMPACT_KIND.account]: 'ACCOUNT_OR_CARD_NOT_FOUND',
  [DELETION_IMPACT_KIND.budget]: 'BUDGET_NOT_FOUND',
  [DELETION_IMPACT_KIND.card]: 'ACCOUNT_OR_CARD_NOT_FOUND',
  [DELETION_IMPACT_KIND.category]: 'CATEGORY_NOT_FOUND',
  [DELETION_IMPACT_KIND.institution]: 'INSTITUTION_NOT_FOUND',
  [DELETION_IMPACT_KIND.loan]: 'LOAN_NOT_FOUND',
  [DELETION_IMPACT_KIND.merchant]: 'MERCHANT_NOT_FOUND',
  [DELETION_IMPACT_KIND.receivable]: 'RECEIVABLE_NOT_FOUND',
  [DELETION_IMPACT_KIND.savingsGoal]: 'SAVINGS_GOAL_NOT_FOUND',
  [DELETION_IMPACT_KIND.transaction]: 'TRANSACTION_NOT_FOUND',
};

function notFound(kind: DeletionImpactKind, id: string): AiCapabilityError {
  return new AiCapabilityError(NOT_FOUND_CODE[kind], `${kind} not found`, {
    id,
  });
}
