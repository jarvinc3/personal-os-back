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
import {
  DELETION_ENTITY,
  type DeletionEntity,
} from '../shared/domain/deletion-snapshot';
import { recycleBinEntryKey } from '../shared/domain/recycle-bin';
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import { financePreview } from './finance-ai-preview';
import { asObject } from './finance-ai-views';

const DELETION_ENTITIES = Object.values(DELETION_ENTITY) as [
  DeletionEntity,
  ...DeletionEntity[],
];

/** Cómo se nombra cada tipo en la tarjeta, con su artículo. */
const KIND_NOUN: Record<DeletionEntity, string> = {
  [DELETION_ENTITY.account]: 'la cuenta',
  [DELETION_ENTITY.card]: 'la tarjeta',
  [DELETION_ENTITY.institution]: 'la institución',
  [DELETION_ENTITY.loan]: 'el préstamo',
  [DELETION_ENTITY.transaction]: 'el movimiento',
  [DELETION_ENTITY.category]: 'la categoría',
  [DELETION_ENTITY.budget]: 'el presupuesto',
  [DELETION_ENTITY.savingsGoal]: 'la meta de ahorro',
  [DELETION_ENTITY.receivable]: 'el cobro',
  [DELETION_ENTITY.reconciliation]: 'la conciliación',
};

/** Filas del listado que ve el modelo; la papelera completa no cabe en un turno. */
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

const LIST_INPUT = z
  .object({
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_LIMIT)
      .describe(`Cuántos borrados listar, hasta ${MAX_LIMIT}.`)
      .optional(),
  })
  .strict();

const RESTORE_INPUT = z
  .object({
    kind: z
      .enum(DELETION_ENTITIES)
      .describe('Tipo del registro borrado, tal como lo devuelve la papelera.'),
    id: z.string().uuid().describe('Id del registro borrado.'),
  })
  .strict();

const LIST_RESULT_PROPERTIES: Record<string, JsonObject> = {
  archived: {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        type: { type: 'string' },
        id: { type: 'string' },
        label: { type: 'string' },
      },
      required: ['type', 'id', 'label'],
    },
  },
  deleted: {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        type: { type: 'string' },
        id: { type: 'string' },
        label: { type: ['string', 'null'] },
        deletedAt: { type: 'string' },
      },
      required: ['type', 'id', 'label', 'deletedAt'],
    },
  },
  hasMore: { type: 'boolean' },
};

const RESTORE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  kind: { type: 'string' },
  id: { type: 'string' },
  label: { type: ['string', 'null'] },
  restored: { type: 'boolean' },
};

/** La papelera: qué está borrado y cómo volver a traerlo. */
export function recycleBinListDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_recycle_bin_list',
    moduleSlug: 'finance',
    title: 'Ver la papelera',
    version: 1,
    description:
      'Devuelve lo que está en la papelera: los registros archivados y los borrados que todavía se pueden restaurar, con su tipo, su etiqueta y la fecha del borrado. Una lectura no pide confirmación.',
    input: financeActionInput(LIST_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...LIST_RESULT_PROPERTIES },
      required: Object.keys(LIST_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler: (ctx, args) => executeRecycleBinList({ facade, ctx, args }),
  });
}

export function recycleBinRestoreDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_recycle_bin_restore',
    moduleSlug: 'finance',
    title: 'Restaurar desde la papelera',
    version: 1,
    description:
      'Vuelve a crear un registro borrado con todo lo que se guardó en su borrado, usando el mismo `restore` de la ruta REST. Se deshace borrándolo otra vez. Siempre pide confirmación.',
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
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeRecycleBinRestore({ facade, ctx, args }),
    preview: (ctx, args) => previewRecycleBinRestore({ facade, ctx, args }),
    undo: async (ctx, input) => {
      const ref = readRestoreRef(input.payload);
      await facade.deleteEntity(ctx.userId, ref);
      return { kind: ref.kind, id: ref.id, deleted: true };
    },
    undoCheck: async (ctx, input) => {
      const ref = readRestoreRef(input.payload);
      const pending = await facade.pendingDeletions(ctx.userId, [ref]);
      return pending.size === 0 ? null : 'UNDO_TARGET_CHANGED';
    },
  });
}

async function executeRecycleBinList({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = LIST_INPUT.parse(args);
  const view = await facade.getRecycleBin(ctx.userId, {
    limit: input.limit ?? DEFAULT_LIMIT,
  });
  return {
    archived: view.archived.map((item) => ({
      type: item.type,
      id: item.id,
      label: item.label,
    })),
    deleted: view.items.map((item) => ({
      type: item.type,
      id: item.id,
      label: item.label,
      deletedAt: item.deletedAt,
    })),
    hasMore: view.hasMore,
  };
}

async function previewRecycleBinRestore({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = RESTORE_INPUT.parse(args);
  const entry = await findTrashed({ facade, ctx, input });
  const noun = KIND_NOUN[input.kind];
  return financePreview({
    summary: `Se restaura ${entry.label ? `${noun} ${entry.label}` : noun} desde la papelera`,
    total: 1,
    examples: [
      { label: entry.label ?? noun, detail: `${input.kind} que vuelve` },
    ],
    warnings: [],
  });
}

async function executeRecycleBinRestore({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = RESTORE_INPUT.parse(args);
  const entry = await findTrashed({ facade, ctx, input });
  await facade.restoreEntity(ctx.userId, input);
  return {
    kind: input.kind,
    id: input.id,
    label: entry.label,
    restored: true,
  };
}

/** El registro tiene que estar en la papelera: si no, no hay nada que traer. */
async function findTrashed({
  facade,
  ctx,
  input,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  input: { kind: DeletionEntity; id: string };
}): Promise<{ label: string | null }> {
  const view = await facade.getRecycleBin(ctx.userId, { limit: MAX_LIMIT });
  const entry = view.items.find(
    (item) =>
      recycleBinEntryKey(item.type, item.id) ===
      recycleBinEntryKey(input.kind, input.id),
  );
  if (!entry) {
    throw new AiCapabilityError(
      'DELETION_TARGET_NOT_IN_TRASH',
      'The record is not in the recycle bin',
      { kind: input.kind, id: input.id },
    );
  }
  return { label: entry.label };
}

/** La referencia guardada en la acción, para su deshacer. */
function readRestoreRef(payload: JsonObject): {
  kind: DeletionEntity;
  id: string;
} {
  const restored = asObject(payload);
  const kind = restored?.kind;
  const id = restored?.id;
  if (
    typeof kind !== 'string' ||
    !(DELETION_ENTITIES as readonly string[]).includes(kind) ||
    typeof id !== 'string'
  ) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The restore has no record',
      {},
    );
  }
  return { kind: kind as DeletionEntity, id };
}
