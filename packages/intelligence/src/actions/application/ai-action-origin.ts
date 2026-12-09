/** Categorías de origen que ve el dueño; el tipo interno nunca se publica. */
export const AI_ACTION_ORIGINS = [
  'chat',
  'suggestion',
  'email',
  'other',
] as const;

export type AiActionOrigin = (typeof AI_ACTION_ORIGINS)[number];

/** Valores de `ai_actions.origin_type` que escribe el back. */
export const AI_ACTION_ORIGIN_TYPE = {
  CONVERSATION: 'AGENT_CONVERSATION',
  SUGGESTION: 'AGENT_SUGGESTION',
  EMAIL: 'AGENT_EMAIL',
  DEFAULT: 'AGENT',
} as const;

/**
 * Origen para el usuario. Un tipo desconocido —o el `AGENT` de las filas
 * antiguas sin origen— se publica como `other`: el back no inventa de dónde
 * salió la acción.
 */
export function actionOrigin(originType: string): AiActionOrigin {
  switch (originType) {
    case AI_ACTION_ORIGIN_TYPE.CONVERSATION:
      return 'chat';
    case AI_ACTION_ORIGIN_TYPE.SUGGESTION:
      return 'suggestion';
    case AI_ACTION_ORIGIN_TYPE.EMAIL:
      return 'email';
    default:
      return 'other';
  }
}
