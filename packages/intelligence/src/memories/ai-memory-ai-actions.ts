import {
  defineAiAction,
  type AiCapabilityDefinition,
} from '@personal-os/contracts';
import { intelligenceActionInput } from '../capabilities/ai-action-input';
import { AI_MODULE_SLUG } from '../capabilities/ai-module-availability';
import {
  MEMORY_ID_INPUT,
  MEMORY_LIST_INPUT,
  MEMORY_UPDATE_INPUT,
} from './ai-memory-inputs';
import {
  executeMemoryConfirm,
  executeMemoryDelete,
  executeMemoryDiscard,
  executeMemoryList,
  executeMemoryUpdate,
  memoryUndo,
  memoryUndoCheck,
  previewMemoryConfirm,
  previewMemoryDelete,
  previewMemoryUpdate,
} from './ai-memory-execution';
import type { AiMemoriesService } from './ai-memories.service';

export function memoryListDefinition({
  memories,
}: {
  memories: AiMemoriesService;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'ai_memory_list',
    title: 'Consultar tus memorias',
    description:
      'Lista las memorias propias, opcionalmente filtradas por módulo o por estado, hasta 200. Nunca pide confirmación ni crea acciones.',
    moduleSlug: AI_MODULE_SLUG,
    version: 1,
    input: intelligenceActionInput(MEMORY_LIST_INPUT),
    outputSchema: { type: 'object' },
    effect: 'READ',
    handler: (ctx, args) => executeMemoryList({ memories, ctx, args }),
  });
}

export function memoryUpdateDefinition({
  memories,
}: {
  memories: AiMemoriesService;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'ai_memory_update',
    title: 'Editar una memoria',
    description:
      'Cambia el contenido de una memoria propia y la deja confirmada. Se deshace devolviendo el contenido y la confirmación anteriores. Sigue ai.confirmBeforeActions.',
    moduleSlug: AI_MODULE_SLUG,
    version: 1,
    input: intelligenceActionInput(MEMORY_UPDATE_INPUT),
    outputSchema: { type: 'object' },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: 'USER_PREFERENCE',
    handler: (ctx, args) => executeMemoryUpdate({ memories, ctx, args }),
    preview: (ctx, args) => previewMemoryUpdate({ memories, ctx, args }),
    undo: memoryUndo({ memories }),
    undoCheck: memoryUndoCheck({ memories }),
  });
}

export function memoryConfirmDefinition({
  memories,
}: {
  memories: AiMemoriesService;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'ai_memory_confirm',
    title: 'Confirmar una memoria',
    description:
      'Confirma una memoria propuesta para que el agente pueda usarla. Se deshace devolviéndola a su estado anterior. Sigue ai.confirmBeforeActions.',
    moduleSlug: AI_MODULE_SLUG,
    version: 1,
    input: intelligenceActionInput(MEMORY_ID_INPUT),
    outputSchema: { type: 'object' },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: 'USER_PREFERENCE',
    handler: (ctx, args) => executeMemoryConfirm({ memories, ctx, args }),
    preview: (ctx, args) => previewMemoryConfirm({ memories, ctx, args }),
    undo: memoryUndo({ memories }),
    undoCheck: memoryUndoCheck({ memories }),
  });
}

export function memoryDiscardDefinition({
  memories,
}: {
  memories: AiMemoriesService;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'ai_memory_discard',
    title: 'Descartar una memoria propuesta',
    description:
      'Descarta (borra) una memoria propuesta que aún no se confirmó. Siempre pide confirmación y no se puede deshacer.',
    moduleSlug: AI_MODULE_SLUG,
    version: 1,
    input: intelligenceActionInput(MEMORY_ID_INPUT),
    outputSchema: { type: 'object' },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: 'ALWAYS',
    handler: (ctx, args) => executeMemoryDiscard({ memories, ctx, args }),
    preview: (ctx, args) =>
      previewMemoryDelete({ memories, ctx, args, action: 'discard' }),
  });
}

export function memoryDeleteDefinition({
  memories,
}: {
  memories: AiMemoriesService;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'ai_memory_delete',
    title: 'Borrar una memoria',
    description:
      'Borra definitivamente una memoria propia. Siempre pide confirmación, no se puede deshacer y la vista previa muestra el dato que se borra.',
    moduleSlug: AI_MODULE_SLUG,
    version: 1,
    input: intelligenceActionInput(MEMORY_ID_INPUT),
    outputSchema: { type: 'object' },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'IRREVERSIBLE',
    confirmation: 'ALWAYS',
    handler: (ctx, args) => executeMemoryDelete({ memories, ctx, args }),
    preview: (ctx, args) =>
      previewMemoryDelete({ memories, ctx, args, action: 'delete' }),
  });
}
