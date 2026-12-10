import type { AiAction as StoredAiAction } from '@personal-os/database';
import type { AiActionPreview } from '@personal-os/contracts';
import { isJsonObject } from '../../capabilities/ai-capability-definition';
import { appliedActionLabel } from '../../capabilities/ai-tool-labels';
import type { AiActionEmailSource } from './ai-action-source';
import { actionOrigin, type AiActionOrigin } from './ai-action-origin';
import { storedPreview } from './ai-action-preview';
import type { AiActionUndoAssessment } from './ai-action-undo';

/** Texto de una acción sin etiqueta: solo pasa en filas de capacidades retiradas. */
const FALLBACK_ACTION_TITLE = 'Acción del agente';

/** Resultado que se publica para una acción ya guardada, sin volver a ejecutarla. */
export type StoredAiActionOutcome =
  | 'PENDING_CONFIRMATION'
  | 'EXECUTED'
  | 'ALREADY_EXECUTED'
  | 'ALREADY_CLAIMED'
  | 'FORBIDDEN'
  | 'FAILED'
  | 'CANCELLED'
  | 'UNDONE';

/** Acción tal como la pinta el cliente, igual en el stream y en el historial. */
export type StoredAiActionView = {
  id: string;
  actionType: string;
  targetModule: string;
  policy: StoredAiAction['policy'];
  status: StoredAiAction['status'];
  outcome: StoredAiActionOutcome;
  /** Categoría de origen para el usuario; nunca el tipo interno. */
  origin: AiActionOrigin;
  /** Referencia mínima al correo; `null` si la acción no viene de uno. */
  source: AiActionEmailSource | null;
  /** Lo que la acción va a afectar; `null` en una acción sin vista previa. */
  preview: AiActionPreview | null;
  /** Proveedor y modelo que propusieron la acción; `null` si no se registró. */
  provider: string | null;
  model: string | null;
  payload: Record<string, unknown>;
  result: Record<string, unknown> | null;
  createdAt: Date;
  /** Conversación de la que salió la propuesta; nula si no vino del chat. */
  conversationId: string | null;
  /** Versión de la capacidad con la que se ejecutó. */
  actionVersion: number | null;
  /** Grupo de pasos de una acción entre módulos; `null` si es una acción suelta. */
  groupId: string | null;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  undoneAt: Date | null;
  executedAt: Date | null;
  /** Texto legible de la acción, ya armado por el back. */
  title: string;
};

/** Acción del historial: su vista más si se puede deshacer y por qué no. */
export type AiActionHistoryView = StoredAiActionView & AiActionUndoAssessment;

/**
 * Marca que la notificación de una propuesta proactiva abre una acción del
 * agente en el chat, no un aviso informativo.
 */
export const AGENT_ACTION_KIND = 'agent-action';

/** Contexto de invocación con el que el chat abre la acción propuesta. */
export type AgentActionContext = { route: string };

/**
 * La acción propuesta pertenece al módulo que declara su capacidad, así que el
 * chat abre la vista raíz de ese módulo. El cliente completa la vista concreta.
 */
export function agentActionContext(moduleSlug: string): AgentActionContext {
  return { route: `/${moduleSlug}` };
}

export function storedActionView(
  action: StoredAiAction,
  source: AiActionEmailSource | null,
): StoredAiActionView {
  const payload = isJsonObject(action.payload) ? action.payload : {};
  const appliedResult = isJsonObject(action.result) ? action.result : null;
  return {
    id: action.id,
    actionType: action.actionType,
    targetModule: action.targetModule,
    policy: action.policy,
    status: action.status,
    outcome: action.undoneAt
      ? 'UNDONE'
      : actionOutcomeFromStatus(action.status),
    origin: actionOrigin(action.originType),
    source,
    preview: storedPreview(action.preview),
    provider: action.provider,
    model: action.model,
    // El payload se validó como objeto JSON al crear la propuesta y el resultado
    // lo escribe el servicio de acciones; el DTO publica un objeto.
    payload,
    result: appliedResult,
    createdAt: action.createdAt,
    conversationId: action.conversationId,
    actionVersion: action.actionVersion,
    groupId: action.groupId,
    confirmedAt: action.confirmedAt,
    cancelledAt: action.cancelledAt,
    undoneAt: action.undoneAt,
    executedAt: action.executedAt,
    title:
      appliedActionLabel({
        capabilityId: action.actionType,
        payload,
        appliedResult,
      }) ?? FALLBACK_ACTION_TITLE,
  };
}

/**
 * Una acción guardada no tiene `outcome`: se deriva de su estado. `RUNNING` se
 * publica como `ALREADY_CLAIMED` porque otra petición ya la tomó para ejecutarla.
 */
export function actionOutcomeFromStatus(
  status: StoredAiAction['status'],
): StoredAiActionOutcome {
  switch (status) {
    case 'PENDING':
      return 'PENDING_CONFIRMATION';
    case 'RUNNING':
      return 'ALREADY_CLAIMED';
    case 'SUCCESS':
      return 'EXECUTED';
    case 'FAILED':
      return 'FAILED';
    case 'CANCELLED':
      return 'CANCELLED';
    default: {
      const unhandled: never = status;
      throw new Error(`Unhandled AI action status: ${String(unhandled)}`);
    }
  }
}
