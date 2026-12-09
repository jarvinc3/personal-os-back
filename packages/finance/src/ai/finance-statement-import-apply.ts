import { NotFoundException } from '@nestjs/common';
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
import { financeActionInput } from './finance-action-input';
import { ALWAYS_CONFIRM } from './finance-ai-confirmation';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewMoney,
} from './finance-ai-preview';

/** Estados en los que la importación todavía se puede aplicar. */
const READY = 'READY';

/** La decisión de una línea que crea un movimiento al aplicar. */
const CREATED = 'CREATE';

/** La decisión de una línea que ya tiene su movimiento. */
const MATCHED = 'MATCH';

const APPLY_INPUT = z
  .object({
    importId: z
      .string()
      .uuid()
      .describe('Importación de estado de cuenta, de la papelera de la web.'),
    adjust: z
      .boolean()
      .describe(
        'Crea un ajuste por la diferencia que quede entre el estado de cuenta y la app.',
      )
      .optional(),
  })
  .strict();

const APPLY_RESULT_PROPERTIES: Record<string, JsonObject> = {
  importId: { type: 'string' },
  status: { type: 'string' },
  created: { type: 'number' },
  matched: { type: 'number' },
  adjust: { type: 'boolean' },
};

type ImportView = Awaited<ReturnType<FinanceFacade['getStatementImport']>>;

/**
 * Aplica un estado de cuenta ya analizado en la web: crea los movimientos de
 * las líneas marcadas y cierra el periodo. No sube archivos: el PDF se procesa
 * desde la web.
 */
export function statementImportApplyDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_statement_import_apply',
    moduleSlug: 'finance',
    title: 'Aplicar un estado de cuenta importado',
    version: 1,
    description:
      'Aplica una importación de estado de cuenta que ya está analizada: crea los movimientos de las líneas marcadas como nuevas y concilia las que ya existían. Si la importación ya se aplicó o se descartó, se rechaza. Crea movimientos en lote y no se puede deshacer, así que siempre pide confirmación.',
    input: financeActionInput(APPLY_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...APPLY_RESULT_PROPERTIES },
      required: Object.keys(APPLY_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeStatementImportApply({ facade, ctx, args }),
    preview: (ctx, args) => previewStatementImportApply({ facade, ctx, args }),
  });
}

async function executeStatementImportApply({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = APPLY_INPUT.parse(args);
  const view = await requireApplicableImport({ facade, ctx, input });
  const applied = await facade.applyStatementImport(ctx.userId, view.id, {
    adjust: input.adjust === true,
  });
  return {
    importId: applied.id,
    status: applied.status,
    created: createdLines(view).length,
    matched: view.lines.filter((line) => line.decision === MATCHED).length,
    adjust: input.adjust === true,
  };
}

async function previewStatementImportApply({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = APPLY_INPUT.parse(args);
  const view = await requireApplicableImport({ facade, ctx, input });
  const created = createdLines(view);
  const adjust = input.adjust === true && view.difference !== null;
  return financePreview({
    summary: `Se aplican ${created.length} movimientos del estado de cuenta de ${view.target.name}${adjust ? ' y se crea el ajuste por la diferencia' : ''}`,
    total: created.length + (adjust ? 1 : 0),
    examples: [
      ...(adjust ? [adjustmentExample(view)] : []),
      ...created.map(lineExample),
    ],
    warnings: [IRREVERSIBLE_WARNING],
  });
}

/** Las líneas que la aplicación convierte en movimientos nuevos. */
function createdLines(view: ImportView) {
  return view.lines.filter((line) => line.decision === CREATED);
}

type ImportLine = ImportView['lines'][number];

function lineExample(line: ImportLine) {
  return {
    label: line.description,
    detail: `${previewMoney(line.amount, line.currency)} · ${line.date}`,
  };
}

/** El ajuste por la diferencia que aplica la importación cuando se pide. */
function adjustmentExample(view: ImportView) {
  return {
    label: 'Ajuste por diferencia',
    detail: previewMoney(view.difference ?? '0.00', view.target.currency),
  };
}

/** Solo una importación analizada se aplica: las demás respuestas no sirven. */
async function requireApplicableImport({
  facade,
  ctx,
  input,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  input: { importId: string };
}): Promise<ImportView> {
  const view = await facade
    .getStatementImport(ctx.userId, input.importId)
    .catch((error: unknown) => {
      if (error instanceof NotFoundException) {
        throw new AiCapabilityError(
          'STATEMENT_IMPORT_NOT_FOUND',
          'Statement import not found',
          { importId: input.importId },
        );
      }
      throw error;
    });
  if (view.status !== READY) {
    throw new AiCapabilityError(
      'STATEMENT_IMPORT_NOT_APPLICABLE',
      `The statement import is ${view.status}`,
      { importId: input.importId, status: view.status },
    );
  }
  return view;
}
