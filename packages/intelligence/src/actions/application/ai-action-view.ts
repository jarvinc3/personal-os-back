import type { AiAction as StoredAiAction } from '@personal-os/database';

/** Resultado que se publica para una acción ya guardada, sin volver a ejecutarla. */
export type StoredAiActionOutcome =
  | 'PENDING_CONFIRMATION'
  | 'EXECUTED'
  | 'ALREADY_EXECUTED'
  | 'ALREADY_CLAIMED'
  | 'FORBIDDEN'
  | 'FAILED'
  | 'CANCELLED';

/** Acción tal como la pinta el cliente, igual en el stream y en el historial. */
export type StoredAiActionView = {
  id: string;
  actionType: string;
  targetModule: string;
  policy: StoredAiAction['policy'];
  status: StoredAiAction['status'];
  outcome: StoredAiActionOutcome;
  payload: Record<string, unknown>;
  result: Record<string, unknown> | null;
  createdAt: Date;
  /** Conversación de la que salió la propuesta; nula si no vino del chat. */
  conversationId: string | null;
  /** Versión de la capacidad con la que se ejecutó. */
  actionVersion: number | null;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  undoneAt: Date | null;
};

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

export function storedActionView(action: StoredAiAction): StoredAiActionView {
  return {
    id: action.id,
    actionType: action.actionType,
    targetModule: action.targetModule,
    policy: action.policy,
    status: action.status,
    outcome: actionOutcomeFromStatus(action.status),
    // El payload se validó como objeto JSON al crear la propuesta y el resultado
    // lo escribe el servicio de acciones; el DTO publica un objeto.
    payload: action.payload as Record<string, unknown>,
    result: action.result as Record<string, unknown> | null,
    createdAt: action.createdAt,
    conversationId: action.conversationId,
    actionVersion: action.actionVersion,
    confirmedAt: action.confirmedAt,
    cancelledAt: action.cancelledAt,
    undoneAt: action.undoneAt,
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
