import {
  AiCapabilityError,
  type AiActionPreview,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { runIntelligenceAction } from '../capabilities/ai-capability-errors';
import {
  readJsonObject,
  toJsonObject,
} from '../capabilities/ai-capability-json';
import {
  IRREVERSIBLE_WARNING,
  intelligencePreview,
} from '../capabilities/ai-capability-preview';
import type { AiMemoriesService, AiMemoryView } from './ai-memories.service';
import {
  MEMORY_ID_INPUT,
  MEMORY_LIST_INPUT,
  MEMORY_LIST_LIMIT,
  MEMORY_UPDATE_INPUT,
} from './ai-memory-inputs';
import { memoryContentError, normalizeMemoryContent } from './ai-memory-rules';

export async function executeMemoryList({
  memories,
  ctx,
  args,
}: {
  memories: AiMemoriesService;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = MEMORY_LIST_INPUT.parse(args);
  const rows = await runIntelligenceAction({
    run: () =>
      memories.list({
        userId: ctx.userId,
        moduleSlug: input.moduleSlug,
        status: input.status,
      }),
  });
  return toJsonObject({ memories: rows.slice(0, MEMORY_LIST_LIMIT) });
}

export async function executeMemoryUpdate({
  memories,
  ctx,
  args,
}: {
  memories: AiMemoriesService;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = MEMORY_UPDATE_INPUT.parse(args);
  const previous = await requireMemory(memories, ctx.userId, input.memoryId);
  const updated = await runIntelligenceAction({
    notFoundCode: 'MEMORY_NOT_FOUND',
    conflictCode: 'MEMORY_LIMIT_REACHED',
    run: () => memories.update(ctx.userId, input.memoryId, input.content),
  });
  return toJsonObject({
    ...updated,
    previous: { content: previous.content, confirmed: previous.confirmed },
  });
}

export async function previewMemoryUpdate({
  memories,
  ctx,
  args,
}: {
  memories: AiMemoriesService;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = MEMORY_UPDATE_INPUT.parse(args);
  const previous = await requireMemory(memories, ctx.userId, input.memoryId);
  const content = normalizeMemoryContent(input.content);
  const error = memoryContentError(content);
  if (error) {
    throw new AiCapabilityError('CAPABILITY_INVALID_ARGUMENTS', error, {});
  }
  return intelligencePreview({
    summary: `Se edita la memoria: «${previous.content}» → «${content}»`,
    total: 1,
    examples: [
      {
        label: 'Memoria',
        detail: `Antes: ${previous.content} · Después: ${content}`,
      },
    ],
    warnings: [],
  });
}

export async function executeMemoryConfirm({
  memories,
  ctx,
  args,
}: {
  memories: AiMemoriesService;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = MEMORY_ID_INPUT.parse(args);
  const previous = await requireMemory(memories, ctx.userId, input.memoryId);
  const confirmed = await runIntelligenceAction({
    notFoundCode: 'MEMORY_NOT_FOUND',
    conflictCode: 'MEMORY_LIMIT_REACHED',
    run: () => memories.confirm(ctx.userId, input.memoryId),
  });
  return toJsonObject({
    ...confirmed,
    previous: { content: previous.content, confirmed: previous.confirmed },
  });
}

export async function previewMemoryConfirm({
  memories,
  ctx,
  args,
}: {
  memories: AiMemoriesService;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<AiActionPreview> {
  const input = MEMORY_ID_INPUT.parse(args);
  const memory = await requireMemory(memories, ctx.userId, input.memoryId);
  return intelligencePreview({
    summary: memory.confirmed
      ? `La memoria «${memory.content}» ya está confirmada`
      : `Se confirma la memoria: «${memory.content}»`,
    total: 1,
    examples: [
      {
        label: 'Memoria',
        detail: `${memory.content} · ${memory.confirmed ? 'ya confirmada' : 'pasa a confirmada'}`,
      },
    ],
    warnings: [],
  });
}

export async function executeMemoryDiscard({
  memories,
  ctx,
  args,
}: {
  memories: AiMemoriesService;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = MEMORY_ID_INPUT.parse(args);
  await requireMemory(memories, ctx.userId, input.memoryId);
  await runIntelligenceAction({
    notFoundCode: 'MEMORY_NOT_FOUND',
    run: () => memories.discard(ctx.userId, input.memoryId),
  });
  return toJsonObject({ discarded: true, memoryId: input.memoryId });
}

export async function executeMemoryDelete({
  memories,
  ctx,
  args,
}: {
  memories: AiMemoriesService;
  ctx: AiExecutionContext;
  args: unknown;
}): Promise<JsonObject> {
  const input = MEMORY_ID_INPUT.parse(args);
  await requireMemory(memories, ctx.userId, input.memoryId);
  await runIntelligenceAction({
    notFoundCode: 'MEMORY_NOT_FOUND',
    run: () => memories.remove(ctx.userId, input.memoryId),
  });
  return toJsonObject({ deleted: true, memoryId: input.memoryId });
}

export async function previewMemoryDelete({
  memories,
  ctx,
  args,
  action,
}: {
  memories: AiMemoriesService;
  ctx: AiExecutionContext;
  args: unknown;
  action: 'discard' | 'delete';
}): Promise<AiActionPreview> {
  const input = MEMORY_ID_INPUT.parse(args);
  const memory = await requireMemory(memories, ctx.userId, input.memoryId);
  const verb = action === 'discard' ? 'Se descarta' : 'Se borra';
  const noun = action === 'discard' ? 'la propuesta de memoria' : 'la memoria';
  return intelligencePreview({
    summary: `${verb} ${noun}: «${memory.content}»`,
    total: 1,
    examples: [{ label: 'Memoria', detail: memory.content }],
    warnings: [IRREVERSIBLE_WARNING],
  });
}

async function requireMemory(
  memories: AiMemoriesService,
  userId: string,
  memoryId: string,
): Promise<AiMemoryView> {
  const memory = await runIntelligenceAction({
    run: () => memories.findView(userId, memoryId),
  });
  if (!memory) {
    throw new AiCapabilityError('MEMORY_NOT_FOUND', 'Memoria no encontrada', {
      memoryId,
    });
  }
  return memory;
}

function readMemoryId(payload: JsonObject): string {
  const memoryId = payload.memoryId;
  if (typeof memoryId === 'string' && memoryId) {
    return memoryId;
  }
  throw new AiCapabilityError(
    'CAPABILITY_INVALID_ARGUMENTS',
    'The stored action has no memoryId',
    {},
  );
}

function readPreviousState(appliedResult: JsonObject | null): {
  content: string;
  confirmed: boolean;
} {
  const previous = readJsonObject(appliedResult?.previous);
  if (
    !previous ||
    typeof previous.content !== 'string' ||
    typeof previous.confirmed !== 'boolean'
  ) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no previous memory state',
      {},
    );
  }
  return { content: previous.content, confirmed: previous.confirmed };
}

export function memoryUndo({
  memories,
}: {
  memories: AiMemoriesService;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const memoryId = readMemoryId(input.payload);
    const previous = readPreviousState(input.appliedResult);
    const restored = await memories.restore({
      userId: ctx.userId,
      memoryId,
      content: previous.content,
      confirmed: previous.confirmed,
    });
    return toJsonObject({
      memoryId,
      content: restored.content,
      confirmed: restored.confirmed,
      restored: true,
    });
  };
}

export function memoryUndoCheck({
  memories,
}: {
  memories: AiMemoriesService;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const memoryId = readMemoryId(input.payload);
    const current = await memories.findView(ctx.userId, memoryId);
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const applied = input.appliedResult;
    if (
      !applied ||
      typeof applied.content !== 'string' ||
      typeof applied.confirmed !== 'boolean'
    ) {
      return 'UNDO_TARGET_CHANGED';
    }
    return current.content === applied.content &&
      current.confirmed === applied.confirmed
      ? null
      : 'UNDO_TARGET_CHANGED';
  };
}
