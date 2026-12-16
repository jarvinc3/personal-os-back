import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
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
import { z } from 'zod';
import type { FinanceFacade } from '../finance.facade';
import { toMoney } from '../shared/domain/money';
import { financeActionInput } from './finance-action-input';
import {
  ALWAYS_CONFIRM,
  REVERSIBLE_WRITE_CONFIRMATION,
} from './finance-ai-confirmation';
import {
  financePreview,
  IRREVERSIBLE_WARNING,
  previewCount,
  previewDay,
  previewMoney,
} from './finance-ai-preview';
import {
  requireOwnedAccount,
  requireOwnedCard,
  requireOwnedTransaction,
  withDomainNotFound,
} from './finance-ai-targets';
import { asObject, textValue } from './finance-ai-views';
import { statementView } from './finance-statement-read';

const MAX_IMPORT_LINES = 50;
const MAX_IMPORT_LINES_PREVIEW = 10;
const LINE_DECISIONS = ['MATCH', 'CREATE', 'IGNORE'] as const;
const MONEY_PATTERN = /^-?\d+(\.\d{1,2})?$/;

const IMPORT_GET_INPUT = z
  .object({
    importId: z
      .string()
      .uuid()
      .describe('Importación de estado de cuenta, de la web.'),
  })
  .strict();

const IMPORT_UPLOAD_TARGET = z
  .object({
    cardId: z
      .string()
      .uuid()
      .describe('Tarjeta de crédito del estado de cuenta.')
      .optional(),
    accountId: z
      .string()
      .uuid()
      .describe('Cuenta del estado de cuenta.')
      .optional(),
  })
  .strict()
  .refine(
    (value) => Boolean(value.cardId) !== Boolean(value.accountId),
    'Indica exactamente uno de cardId o accountId',
  );

const LINE_UPDATE_INPUT = z
  .object({
    importId: z
      .string()
      .uuid()
      .describe(
        'Importación de estado de cuenta, de finance_statement_import_get.',
      ),
    lineId: z
      .string()
      .uuid()
      .describe('Línea de la importación, de finance_statement_import_get.'),
    decision: z
      .enum(LINE_DECISIONS)
      .describe(
        'CREATE crea un movimiento, MATCH lo enlaza a uno existente e IGNORE la descarta.',
      ),
    transactionId: z
      .string()
      .uuid()
      .nullable()
      .describe('Movimiento existente cuando la decisión es MATCH.')
      .optional(),
  })
  .strict();

const DISCARD_INPUT = IMPORT_GET_INPUT;

const CARD_STATEMENT_UPDATE_INPUT = z
  .object({
    cardId: z
      .string()
      .uuid()
      .describe('Tarjeta de crédito del estado de cuenta.'),
    statementId: z
      .string()
      .min(1)
      .describe('Estado de cuenta, de finance_card_statement_list.'),
    minimumPayment: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Pago mínimo nuevo, con dos decimales.')
      .optional(),
    closingBalance: z
      .string()
      .regex(MONEY_PATTERN)
      .describe('Saldo de cierre nuevo, con dos decimales.')
      .optional(),
    dueDate: z
      .string()
      .refine(
        (value) => !Number.isNaN(Date.parse(value)),
        'Vencimiento con fecha inválida',
      )
      .describe('Vencimiento nuevo, en fecha ISO (AAAA-MM-DD).')
      .optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.minimumPayment !== undefined ||
      value.closingBalance !== undefined ||
      value.dueDate !== undefined,
    'Indica al menos un campo para cambiar',
  );

const NULLABLE_STRING: JsonObject = { type: ['string', 'null'] };
const STATEMENT_IMPORT_TARGET_PROPERTIES: Record<string, JsonObject> = {
  kind: { type: 'string' },
  id: { type: 'string' },
  name: { type: 'string' },
  currency: { type: 'string' },
};
const STATEMENT_IMPORT_HEADER_PROPERTIES: Record<string, JsonObject> = {
  currency: { type: 'string' },
  periodStart: NULLABLE_STRING,
  periodEnd: NULLABLE_STRING,
  dueDate: NULLABLE_STRING,
  previousBalance: NULLABLE_STRING,
  closingBalance: NULLABLE_STRING,
  minimumPayment: NULLABLE_STRING,
};
const STATEMENT_IMPORT_COUNT_PROPERTIES: Record<string, JsonObject> = {
  lines: { type: 'number' },
  matched: { type: 'number' },
  missing: { type: 'number' },
  extra: { type: 'number' },
};
const STATEMENT_IMPORT_LINE_PROPERTIES: Record<string, JsonObject> = {
  lineId: { type: 'string' },
  date: { type: 'string' },
  description: { type: 'string' },
  amount: { type: 'string' },
  currency: { type: 'string' },
  type: { type: 'string' },
  reference: NULLABLE_STRING,
  decision: { type: 'string' },
  categoryId: NULLABLE_STRING,
  categoryName: NULLABLE_STRING,
  transactionId: NULLABLE_STRING,
};
const STATEMENT_IMPORT_PROPERTIES: Record<string, JsonObject> = {
  importId: { type: 'string' },
  status: { type: 'string' },
  error: NULLABLE_STRING,
  failureReason: NULLABLE_STRING,
  target: {
    type: 'object',
    properties: { ...STATEMENT_IMPORT_TARGET_PROPERTIES },
    required: Object.keys(STATEMENT_IMPORT_TARGET_PROPERTIES),
    additionalProperties: false,
  },
  header: {
    type: 'object',
    properties: { ...STATEMENT_IMPORT_HEADER_PROPERTIES },
    required: Object.keys(STATEMENT_IMPORT_HEADER_PROPERTIES),
    additionalProperties: false,
  },
  period: {
    type: ['object', 'null'],
    properties: {
      from: { type: 'string' },
      to: { type: 'string' },
    },
    required: ['from', 'to'],
  },
  counts: {
    type: 'object',
    properties: { ...STATEMENT_IMPORT_COUNT_PROPERTIES },
    required: Object.keys(STATEMENT_IMPORT_COUNT_PROPERTIES),
    additionalProperties: false,
  },
  difference: NULLABLE_STRING,
  adjustment: {
    type: ['object', 'null'],
    properties: {
      amount: { type: 'string' },
      currency: { type: 'string' },
    },
    required: ['amount', 'currency'],
  },
  lineCount: { type: 'number' },
  hasMoreLines: { type: 'boolean' },
  lines: {
    type: 'array',
    items: {
      type: 'object',
      properties: { ...STATEMENT_IMPORT_LINE_PROPERTIES },
      required: Object.keys(STATEMENT_IMPORT_LINE_PROPERTIES),
      additionalProperties: false,
    },
  },
  createdAt: { type: 'string' },
  appliedAt: NULLABLE_STRING,
};

const UPLOAD_RESULT_PROPERTIES: Record<string, JsonObject> = {
  importId: { type: 'string' },
};

const LINE_UPDATE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  importId: { type: 'string' },
  status: { type: 'string' },
  lineId: { type: 'string' },
  decision: { type: 'string' },
  transactionId: NULLABLE_STRING,
  previousDecision: { type: 'string' },
  previousTransactionId: NULLABLE_STRING,
};

const DISCARD_RESULT_PROPERTIES: Record<string, JsonObject> = {
  importId: { type: 'string' },
  discarded: { type: 'boolean' },
};

const CARD_STATEMENT_UPDATE_RESULT_PROPERTIES: Record<string, JsonObject> = {
  cardId: { type: 'string' },
  statementId: { type: 'string' },
  statement: {
    type: 'object',
    properties: {
      statementId: { type: 'string' },
      currency: { type: 'string' },
      cycleStart: { type: 'string' },
      cycleEnd: { type: 'string' },
      dueDate: NULLABLE_STRING,
      closingBalance: { type: 'string' },
      minimumPayment: { type: 'string' },
      paidAmount: { type: 'string' },
      remaining: { type: 'string' },
      status: { type: 'string' },
    },
    required: [
      'statementId',
      'currency',
      'cycleStart',
      'cycleEnd',
      'dueDate',
      'closingBalance',
      'minimumPayment',
      'paidAmount',
      'remaining',
      'status',
    ],
    additionalProperties: false,
  },
  changed: { type: 'array', items: { type: 'string' } },
  previous: {
    type: 'object',
    properties: {
      minimumPayment: { type: 'string' },
      closingBalance: { type: 'string' },
      dueDate: NULLABLE_STRING,
    },
    required: ['minimumPayment', 'closingBalance', 'dueDate'],
    additionalProperties: false,
  },
};

type StatementImportView = Awaited<
  ReturnType<FinanceFacade['getStatementImport']>
>;

export function statementImportGetDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_statement_import_get',
    moduleSlug: 'finance',
    title: 'Ver una importación de estado de cuenta',
    version: 1,
    description:
      'Devuelve una importación de estado de cuenta con su estado, destino, encabezado, diferencia y hasta 50 líneas para revisar. Úsala después de subir el PDF desde la web y antes de cambiar líneas, descartarla o aplicarla.',
    input: financeActionInput(IMPORT_GET_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...STATEMENT_IMPORT_PROPERTIES },
      required: Object.keys(STATEMENT_IMPORT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'READ',
    handler: (ctx, args) =>
      executeStatementImportGet({
        facade,
        userId: ctx.userId,
        args,
      }),
    validateOutput: validateStatementImportView,
  });
}

export function statementImportUploadDefinitions({
  facade,
}: {
  facade: FinanceFacade;
}): readonly AiCapabilityDefinition[] {
  return [
    statementUploadDefinition({
      facade,
      id: 'finance_card_statement_import',
      title: 'Subir el estado de cuenta de una tarjeta',
      field: 'cardId',
      target: 'card',
      targetLabel: 'la tarjeta',
      noun: 'cardId',
      guidance:
        'Para importar un PDF nuevo, pide al usuario que lo suba desde la web de Finanzas; después continúa con finance_statement_import_get.',
    }),
    statementUploadDefinition({
      facade,
      id: 'finance_account_statement_import',
      title: 'Subir el estado de cuenta de una cuenta',
      field: 'accountId',
      target: 'account',
      targetLabel: 'la cuenta',
      noun: 'accountId',
      guidance:
        'Para importar un PDF nuevo, pide al usuario que lo suba desde la web de Finanzas; después continúa con finance_statement_import_get.',
    }),
  ];
}

type StatementUploadTarget = 'card' | 'account';

type StatementUploadSpec = {
  facade: FinanceFacade;
  id: string;
  title: string;
  field: 'cardId' | 'accountId';
  target: StatementUploadTarget;
  targetLabel: string;
  noun: string;
  guidance: string;
};

function statementUploadDefinition(
  spec: StatementUploadSpec,
): AiCapabilityDefinition {
  const input = z
    .object({
      [spec.field]: z
        .string()
        .uuid()
        .describe(
          spec.target === 'card'
            ? 'Tarjeta del estado de cuenta.'
            : 'Cuenta del estado de cuenta.',
        ),
    })
    .strict();

  return defineAiAction({
    id: spec.id,
    moduleSlug: 'finance',
    title: spec.title,
    version: 1,
    description: `Sube y analiza el PDF del estado de cuenta de ${spec.targetLabel}. El chat todavía no recibe archivos: ${spec.guidance}`,
    input: financeActionInput(input),
    outputSchema: {
      type: 'object',
      properties: { ...UPLOAD_RESULT_PROPERTIES },
      required: Object.keys(UPLOAD_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    undoOffered: false,
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler: (ctx, args) =>
      rejectStatementUpload({
        facade: spec.facade,
        ctx,
        args,
        target: spec.target,
      }),
    preview: (ctx, args) =>
      rejectStatementUpload({
        facade: spec.facade,
        ctx,
        args,
        target: spec.target,
      }),
    validateOutput(value) {
      const output = asObject(value);
      if (!output || typeof output.importId !== 'string') {
        throw new Error('Finance statement import upload output is invalid');
      }
      return output;
    },
  });
}

async function rejectStatementUpload({
  facade,
  ctx,
  args,
  target,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
  target: StatementUploadTarget;
}): Promise<never> {
  const parsed = IMPORT_UPLOAD_TARGET.parse(args);
  if (target === 'card' && parsed.cardId) {
    await requireOwnedCard({
      facade,
      userId: ctx.userId,
      cardId: parsed.cardId,
    });
  } else if (target === 'account' && parsed.accountId) {
    await requireOwnedAccount({
      facade,
      userId: ctx.userId,
      accountId: parsed.accountId,
    });
  }
  throw new AiCapabilityError(
    'STATEMENT_IMPORT_REQUIRES_WEB_UPLOAD',
    'The chat cannot receive PDF files; upload it from the web',
    target === 'card'
      ? { cardId: parsed.cardId }
      : { accountId: parsed.accountId },
  );
}

export function statementImportLineUpdateDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_statement_import_line_update',
    moduleSlug: 'finance',
    title: 'Cambiar la decisión de una línea de la importación',
    version: 1,
    description:
      'Cambia si una línea del estado de cuenta crea un movimiento (CREATE), se enlaza a uno existente (MATCH) o se ignora (IGNORE). Cambia lo que se creará al aplicar la importación, así que siempre pide confirmación; se deshace devolviendo la decisión anterior.',
    input: financeActionInput(LINE_UPDATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...LINE_UPDATE_RESULT_PROPERTIES },
      required: Object.keys(LINE_UPDATE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) =>
      executeStatementImportLineUpdate({ facade, ctx, args }),
    preview: (ctx, args) =>
      previewStatementImportLineUpdate({ facade, ctx, args }),
    undo: statementImportLineUpdateUndo({ facade }),
    undoCheck: statementImportLineUpdateUndoCheck({ facade }),
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.importId !== 'string' ||
        typeof output.lineId !== 'string' ||
        typeof output.decision !== 'string'
      ) {
        throw new Error(
          'Finance statement import line update output is invalid',
        );
      }
      return output;
    },
  });
}

export function statementImportDiscardDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_statement_import_discard',
    moduleSlug: 'finance',
    title: 'Descartar una importación de estado de cuenta',
    version: 1,
    description:
      'Descarta una importación de estado de cuenta y pierde sus líneas. Solo aplica a importaciones que todavía no se aplicaron. No se puede deshacer, así que siempre pide confirmación.',
    input: financeActionInput(DISCARD_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...DISCARD_RESULT_PROPERTIES },
      required: Object.keys(DISCARD_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) =>
      executeStatementImportDiscard({ facade, ctx, args }),
    preview: (ctx, args) =>
      previewStatementImportDiscard({ facade, ctx, args }),
    validateOutput(value) {
      const output = asObject(value);
      if (!output || typeof output.importId !== 'string') {
        throw new Error('Finance statement import discard output is invalid');
      }
      return output;
    },
  });
}

export function cardStatementUpdateDefinition({
  facade,
}: {
  facade: FinanceFacade;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_card_statement_update',
    moduleSlug: 'finance',
    title: 'Editar un estado de cuenta de tarjeta',
    version: 1,
    description:
      'Corrige el pago mínimo, el saldo de cierre o el vencimiento de un estado de cuenta de tarjeta. Afecta el estado que lee la web y lo que puede crear una importación posterior, así que siempre pide confirmación.',
    input: financeActionInput(CARD_STATEMENT_UPDATE_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...CARD_STATEMENT_UPDATE_RESULT_PROPERTIES },
      required: Object.keys(CARD_STATEMENT_UPDATE_RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    undoOffered: false,
    confirmation: ALWAYS_CONFIRM,
    handler: (ctx, args) => executeCardStatementUpdate({ facade, ctx, args }),
    preview: (ctx, args) => previewCardStatementUpdate({ facade, ctx, args }),
    validateOutput(value) {
      const output = asObject(value);
      if (
        !output ||
        typeof output.cardId !== 'string' ||
        typeof output.statementId !== 'string' ||
        !asObject(output.statement)
      ) {
        throw new Error('Finance card statement update output is invalid');
      }
      return output;
    },
  });
}

function statementImportView(view: StatementImportView): JsonObject {
  const lines = view.lines.slice(0, MAX_IMPORT_LINES);
  return {
    importId: view.id,
    status: view.status,
    error: view.error,
    failureReason: view.failureReason,
    target: {
      kind: view.target.kind,
      id: view.target.id,
      name: view.target.name,
      currency: view.target.currency,
    },
    header: {
      currency: view.header.currency,
      periodStart: view.header.periodStart,
      periodEnd: view.header.periodEnd,
      dueDate: view.header.dueDate,
      previousBalance: view.header.previousBalance,
      closingBalance: view.header.closingBalance,
      minimumPayment: view.header.minimumPayment,
    },
    period: view.period,
    counts: {
      lines: view.counts.lines,
      matched: view.counts.matched,
      missing: view.counts.missing,
      extra: view.counts.extra,
    },
    difference: view.difference,
    adjustment: view.adjustment,
    lineCount: view.lines.length,
    hasMoreLines: view.lines.length > MAX_IMPORT_LINES,
    lines: lines.map((line) => ({
      lineId: line.id,
      date: line.date,
      description: line.description,
      amount: line.amount,
      currency: line.currency,
      type: line.type,
      reference: line.reference,
      decision: line.decision,
      categoryId: line.categoryId,
      categoryName: line.categoryName,
      transactionId: line.transactionId,
    })),
    createdAt: view.createdAt,
    appliedAt: view.appliedAt,
  };
}

function validateStatementImportView(value: unknown): JsonObject {
  const output = asObject(value);
  if (
    !output ||
    typeof output.importId !== 'string' ||
    typeof output.status !== 'string' ||
    !asObject(output.target) ||
    !Array.isArray(output.lines)
  ) {
    throw new Error('Finance statement import output is invalid');
  }
  return output;
}

async function executeStatementImportGet({
  facade,
  userId,
  args,
}: {
  facade: FinanceFacade;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = IMPORT_GET_INPUT.parse(args);
  const view = await requireStatementImport({
    facade,
    userId,
    importId: input.importId,
  });
  return statementImportView(view);
}

async function requireStatementImport({
  facade,
  userId,
  importId,
}: {
  facade: FinanceFacade;
  userId: string;
  importId: string;
}): Promise<StatementImportView> {
  return withDomainNotFound({
    code: 'STATEMENT_IMPORT_NOT_FOUND',
    run: () => facade.getStatementImport(userId, importId),
  });
}

async function requireReadyStatementImport({
  facade,
  userId,
  importId,
}: {
  facade: FinanceFacade;
  userId: string;
  importId: string;
}): Promise<StatementImportView> {
  const view = await requireStatementImport({ facade, userId, importId });
  if (view.status !== 'READY') {
    throw new AiCapabilityError(
      'STATEMENT_IMPORT_NOT_APPLICABLE',
      `The statement import is ${view.status}`,
      { importId, status: view.status },
    );
  }
  return view;
}

function findImportLine(view: StatementImportView, lineId: string) {
  const line = view.lines.find((candidate) => candidate.id === lineId);
  if (!line) {
    throw new AiCapabilityError(
      'STATEMENT_IMPORT_LINE_NOT_FOUND',
      `Statement import line ${lineId} not found`,
      { importId: view.id, lineId },
    );
  }
  return line;
}

async function executeStatementImportLineUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = LINE_UPDATE_INPUT.parse(args);
  const view = await requireReadyStatementImport({
    facade,
    userId: ctx.userId,
    importId: input.importId,
  });
  const line = findImportLine(view, input.lineId);
  await assertLineTransactionOwned({ facade, ctx, input });
  try {
    const updated = await facade.updateStatementImportLine(ctx.userId, {
      importId: input.importId,
      lineId: input.lineId,
      decision: input.decision,
      ...(input.transactionId !== undefined
        ? { transactionId: input.transactionId }
        : {}),
    });
    const updatedLine = findImportLine(updated, input.lineId);
    return {
      importId: updated.id,
      status: updated.status,
      lineId: updatedLine.id,
      decision: updatedLine.decision,
      transactionId: updatedLine.transactionId,
      previousDecision: line.decision,
      previousTransactionId: line.transactionId,
    };
  } catch (error) {
    throw statementLineError(error);
  }
}

async function assertLineTransactionOwned({
  facade,
  ctx,
  input,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  input: z.infer<typeof LINE_UPDATE_INPUT>;
}): Promise<void> {
  if (input.decision !== 'MATCH' || !input.transactionId) {
    return;
  }
  await requireOwnedTransaction({
    facade,
    userId: ctx.userId,
    transactionId: input.transactionId,
  });
}

function statementLineError(error: unknown): unknown {
  if (error instanceof AiCapabilityError) {
    return error;
  }
  if (error instanceof ConflictException) {
    return new AiCapabilityError(
      'STATEMENT_IMPORT_NOT_APPLICABLE',
      error.message,
      {},
    );
  }
  if (error instanceof BadRequestException) {
    return new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      error.message,
      {},
    );
  }
  if (error instanceof NotFoundException) {
    return new AiCapabilityError(
      'STATEMENT_IMPORT_LINE_NOT_FOUND',
      error.message,
      {},
    );
  }
  return error;
}

async function previewStatementImportLineUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = LINE_UPDATE_INPUT.parse(args);
  const view = await requireReadyStatementImport({
    facade,
    userId: ctx.userId,
    importId: input.importId,
  });
  const line = findImportLine(view, input.lineId);
  await assertLineTransactionOwned({ facade, ctx, input });
  return financePreview({
    summary: `Se cambia la decisión de «${line.description}» de ${line.decision} a ${input.decision}`,
    total: 1,
    examples: [linePreviewExample(line)],
    warnings: [
      'Cambiar la decisión de una línea modifica los movimientos que se crearán o enlazarán al aplicar la importación.',
    ],
  });
}

function linePreviewExample(line: StatementImportView['lines'][number]) {
  return {
    label: line.description,
    detail: `${previewMoney(line.amount, line.currency)} · ${previewDay(line.date)}`,
  };
}

export function statementImportLineUpdateUndo({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedLineUpdate(input);
    const updated = await facade.updateStatementImportLine(ctx.userId, {
      importId: stored.importId,
      lineId: stored.lineId,
      decision: stored.previousDecision,
      transactionId: stored.previousTransactionId,
    });
    return {
      importId: updated.id,
      lineId: stored.lineId,
      decision: previousDecisionOf(updated, stored.lineId),
    };
  };
}

export function statementImportLineUpdateUndoCheck({
  facade,
}: {
  facade: FinanceFacade;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedLineUpdate(input);
    const view = await facade
      .getStatementImport(ctx.userId, stored.importId)
      .catch((error: unknown) => {
        if (error instanceof NotFoundException) {
          return null;
        }
        throw error;
      });
    if (!view) {
      return 'UNDO_TARGET_MISSING';
    }
    const line = view.lines.find((candidate) => candidate.id === stored.lineId);
    if (!line) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = asObject(input.appliedResult);
    if (
      view.status !== 'READY' ||
      line.decision !== applied?.decision ||
      line.transactionId !== (applied?.transactionId ?? null)
    ) {
      return 'UNDO_TARGET_CHANGED';
    }
    return null;
  };
}

function previousDecisionOf(view: StatementImportView, lineId: string): string {
  return findImportLine(view, lineId).decision;
}

function storedLineUpdate(input: AiActionUndoInput): {
  importId: string;
  lineId: string;
  previousDecision: (typeof LINE_DECISIONS)[number];
  previousTransactionId: string | null;
} {
  const payload = asObject(input.payload);
  const applied = asObject(input.appliedResult);
  const importId = payload?.importId;
  const lineId = payload?.lineId;
  const previousDecision = applied?.previousDecision;
  const previousTransactionId = applied?.previousTransactionId;
  if (
    typeof importId !== 'string' ||
    typeof lineId !== 'string' ||
    !(LINE_DECISIONS as readonly unknown[]).includes(previousDecision) ||
    (previousTransactionId !== null &&
      typeof previousTransactionId !== 'string')
  ) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_OUTPUT',
      'The statement line action has no previous decision',
      {},
    );
  }
  return {
    importId,
    lineId,
    previousDecision: previousDecision as (typeof LINE_DECISIONS)[number],
    previousTransactionId,
  };
}

async function executeStatementImportDiscard({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = DISCARD_INPUT.parse(args);
  const view = await requireStatementImport({
    facade,
    userId: ctx.userId,
    importId: input.importId,
  });
  assertImportDiscardable(view);
  try {
    await facade.discardStatementImport(ctx.userId, input.importId);
  } catch (error) {
    if (error instanceof NotFoundException) {
      throw new AiCapabilityError(
        'STATEMENT_IMPORT_NOT_FOUND',
        'Statement import not found',
        { importId: input.importId },
      );
    }
    if (error instanceof ConflictException) {
      throw new AiCapabilityError(
        'STATEMENT_IMPORT_NOT_APPLICABLE',
        error.message,
        { importId: input.importId },
      );
    }
    throw error;
  }
  return { importId: input.importId, discarded: true };
}

function assertImportDiscardable(view: StatementImportView): void {
  if (view.status === 'APPLIED') {
    throw new AiCapabilityError(
      'STATEMENT_IMPORT_NOT_APPLICABLE',
      'The statement import is already applied',
      { importId: view.id, status: view.status },
    );
  }
}

async function previewStatementImportDiscard({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = DISCARD_INPUT.parse(args);
  const view = await requireStatementImport({
    facade,
    userId: ctx.userId,
    importId: input.importId,
  });
  assertImportDiscardable(view);
  const lines = view.lines.slice(0, MAX_IMPORT_LINES_PREVIEW);
  return financePreview({
    summary: `Se descarta la importación de ${view.target.name} y se pierden ${previewCount(view.lines.length, 'línea', 'líneas')}`,
    total: view.lines.length,
    examples: lines.map(linePreviewExample),
    warnings: [IRREVERSIBLE_WARNING],
  });
}

async function executeCardStatementUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = CARD_STATEMENT_UPDATE_INPUT.parse(args);
  const loaded = await loadCardStatementUpdate({ facade, ctx, input });
  await facade.updateCardStatement(ctx.userId, {
    cardId: input.cardId,
    statementId: input.statementId,
    dto: {
      ...(input.minimumPayment !== undefined
        ? { minimumPayment: toMoney(input.minimumPayment).toNumber() }
        : {}),
      ...(input.closingBalance !== undefined
        ? { closingBalance: toMoney(input.closingBalance).toNumber() }
        : {}),
      ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
    },
  });
  const updated = await loadCardStatementUpdate({ facade, ctx, input });
  return {
    cardId: input.cardId,
    statementId: input.statementId,
    statement: updated.statement,
    changed: changedFields(input).map((field) => field.field),
    previous: previousStatementFields(loaded.statement),
  };
}

async function previewCardStatementUpdate({
  facade,
  ctx,
  args,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = CARD_STATEMENT_UPDATE_INPUT.parse(args);
  const loaded = await loadCardStatementUpdate({ facade, ctx, input });
  const fields = changedFields(input);
  return financePreview({
    summary: `Se edita el estado de cuenta ${input.statementId} de ${loaded.cardName}: ${fields.map((field) => field.label).join(', ')}`,
    total: fields.length,
    examples: fields.map((field) =>
      editFieldExample({ field, previous: loaded.statement, input }),
    ),
    warnings: [],
  });
}

type CardStatementInput = z.infer<typeof CARD_STATEMENT_UPDATE_INPUT>;

async function loadCardStatementUpdate({
  facade,
  ctx,
  input,
}: {
  facade: FinanceFacade;
  ctx: AiExecutionContext;
  input: CardStatementInput;
}) {
  const card = await requireOwnedCard({
    facade,
    userId: ctx.userId,
    cardId: input.cardId,
  });
  const detail = await withDomainNotFound({
    code: 'CARD_STATEMENT_NOT_FOUND',
    run: () =>
      facade.getCardStatement(ctx.userId, input.cardId, input.statementId),
  });
  return {
    cardName: card.name,
    statement: statementView(detail.statement),
  };
}

type StatementEditField = {
  field: 'minimumPayment' | 'closingBalance' | 'dueDate';
  label: string;
};

const STATEMENT_EDIT_FIELDS: readonly StatementEditField[] = [
  { field: 'minimumPayment', label: 'Pago mínimo' },
  { field: 'closingBalance', label: 'Saldo de cierre' },
  { field: 'dueDate', label: 'Vencimiento' },
];

function changedFields(input: CardStatementInput): StatementEditField[] {
  return STATEMENT_EDIT_FIELDS.filter(
    (candidate) => input[candidate.field] !== undefined,
  );
}

function previousStatementFields(statement: JsonObject): JsonObject {
  return {
    minimumPayment: statement.minimumPayment,
    closingBalance: statement.closingBalance,
    dueDate: statement.dueDate,
  };
}

function editFieldExample({
  field,
  previous,
  input,
}: {
  field: StatementEditField;
  previous: JsonObject;
  input: CardStatementInput;
}) {
  const before = textValue(previous[field.field]) ?? '—';
  const after = input[field.field];
  return {
    label: field.label,
    detail: `${before} → ${after ?? '—'}`,
  };
}
