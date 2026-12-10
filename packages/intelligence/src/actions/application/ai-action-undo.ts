import { DAY_MS } from '@personal-os/contracts';
import type { AiCapabilityDescriptor } from '@personal-os/contracts';
import type { AiAction as StoredAiAction } from '@personal-os/database';

/** Motivos por los que una acción aplicada no se puede deshacer. */
export const AI_ACTION_UNDO_REASONS = {
  UNDO_ALREADY_DONE: 'La acción ya se deshizo.',
  UNDO_NOT_APPLIED: 'La acción no está aplicada.',
  UNDO_CAPABILITY_MISSING: 'La capacidad de esta acción ya no está registrada.',
  UNDO_IRREVERSIBLE: 'La acción es irreversible.',
  UNDO_WINDOW_EXPIRED: 'El plazo para deshacer venció.',
  UNDO_TARGET_CHANGED: 'El registro cambió después de aplicar la acción.',
  UNDO_TARGET_MISSING: 'El registro ya no existe.',
  UNDO_CHECK_FAILED: 'No se pudo comprobar si la acción se puede deshacer.',
} as const;

export type AiActionUndoBlockCode = keyof typeof AI_ACTION_UNDO_REASONS;

export type AiActionUndoAllowed = {
  undoable: true;
  undoBlockedCode: null;
  undoBlockedReason: null;
};

export type AiActionUndoBlocked = {
  undoable: false;
  /** Motivo tipado para el cliente. */
  undoBlockedCode: AiActionUndoBlockCode;
  /** El mismo motivo en español, listo para mostrar. */
  undoBlockedReason: string;
};

export type AiActionUndoAssessment = AiActionUndoAllowed | AiActionUndoBlocked;

export function undoAllowed(): AiActionUndoAllowed {
  return { undoable: true, undoBlockedCode: null, undoBlockedReason: null };
}

export function undoBlocked(code: AiActionUndoBlockCode): AiActionUndoBlocked {
  return {
    undoable: false,
    undoBlockedCode: code,
    undoBlockedReason: AI_ACTION_UNDO_REASONS[code],
  };
}

type UndoableAction = Pick<
  StoredAiAction,
  'status' | 'undoneAt' | 'executedAt' | 'createdAt'
>;

/**
 * Si una acción aplicada se puede deshacer sin consultar el dominio: ya
 * deshecha, sin aplicar, sin definición, irreversible o fuera de la ventana.
 * La comprobación de que el registro sigue intacto es del módulo y llega
 * después, así que esta regla no la adelanta.
 */
export function assessActionUndo({
  action,
  descriptor,
  now,
  windowDays,
}: {
  action: UndoableAction;
  descriptor: AiCapabilityDescriptor | undefined;
  now: Date;
  windowDays: number;
}): AiActionUndoAssessment {
  if (action.undoneAt) {
    return undoBlocked('UNDO_ALREADY_DONE');
  }
  if (action.status !== 'SUCCESS') {
    return undoBlocked('UNDO_NOT_APPLIED');
  }
  if (!descriptor) {
    return undoBlocked('UNDO_CAPABILITY_MISSING');
  }
  if (!descriptor.undoable) {
    return undoBlocked('UNDO_IRREVERSIBLE');
  }
  // Una fila antigua sin `executedAt` cuenta desde que se creó: la ventana
  // nunca se alarga por un dato que falta.
  const appliedAt = action.executedAt ?? action.createdAt;
  if (now.getTime() - appliedAt.getTime() > windowDays * DAY_MS) {
    return undoBlocked('UNDO_WINDOW_EXPIRED');
  }
  return undoAllowed();
}
