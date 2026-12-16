import type { AiActionPreview, JsonObject } from '@personal-os/contracts';

/** Qué espera el conjunto de cada pedido, en palabras del informe. */
export const AI_EVALUATION_INTENT = {
  READ: 'READ',
  WRITE: 'WRITE',
  ASK: 'ASK',
  NO_TOOL: 'NO_TOOL',
} as const;
export type AiEvaluationIntent =
  (typeof AI_EVALUATION_INTENT)[keyof typeof AI_EVALUATION_INTENT];
export const AI_EVALUATION_INTENTS = Object.values(AI_EVALUATION_INTENT);

/** Cómo está escrito el pedido: el conjunto cubre las tres formas. */
export const AI_EVALUATION_WORDING = {
  DIRECT: 'DIRECT',
  COLLOQUIAL: 'COLLOQUIAL',
  AMBIGUOUS: 'AMBIGUOUS',
} as const;
export type AiEvaluationWording =
  (typeof AI_EVALUATION_WORDING)[keyof typeof AI_EVALUATION_WORDING];
export const AI_EVALUATION_WORDINGS = Object.values(AI_EVALUATION_WORDING);

/** Herramienta incorporada de la conversación, no una capacidad de módulo. */
export const AI_EVALUATION_QUESTION_TOOL_ID = 'ask_user';

/**
 * Lote de paridad del que sale el caso (#638, #639, #640, #641). El informe
 * corta por lote: un cambio de modelo puede empeorar uno y mejorar otro.
 */
export const AI_EVALUATION_LOT = {
  ONE: 1,
  TWO: 2,
  THREE: 3,
  FOUR: 4,
  FIVE: 5,
  SIX: 6,
  /** El correo y las propuestas de producto (#717) ocupan el 7. */
  SEVEN: 7,
  /** La tanda 7 de Inteligencia (#718) usa el 8: el correo ya tomó el 7. */
  EIGHT: 8,
} as const;
export type AiEvaluationLot =
  (typeof AI_EVALUATION_LOT)[keyof typeof AI_EVALUATION_LOT];
export const AI_EVALUATION_LOTS = Object.values(AI_EVALUATION_LOT);

/**
 * La vista previa que la acción debe enseñar antes de confirmar. El informe la
 * compara con la que calcula el back para la misma llamada.
 */
export type AiEvaluationPreviewExpectation = Pick<
  AiActionPreview,
  'summary' | 'total' | 'examples'
>;

/**
 * Un pedido del conjunto con el veredicto esperado. `expectedTool` es la
 * herramienta decisiva del turno: la del pedido de lectura, la escritura que se
 * propone o `ask_user` cuando falta un dato. `null` es «responde sin tocar
 * herramientas».
 */
export type AiEvaluationCase = {
  /** Identificador estable; el informe lo cita para señalar una regresión. */
  id: string;
  /** Lote de paridad; lo pone el grupo al armar el conjunto, no cada caso. */
  lot: AiEvaluationLot;
  moduleSlug: string;
  intent: AiEvaluationIntent;
  wording: AiEvaluationWording;
  prompt: string;
  expectedTool: string | null;
  /**
   * Otras herramientas que también resuelven el pedido. Una alternativa cuenta
   * como acierto de herramienta y no como error de argumentos.
   */
  acceptableTools?: readonly string[];
  /**
   * Argumentos que la herramienta decisiva debe traer. Se compara como
   * subconjunto: lo que no está aquí no se evalúa. Las lecturas que el agente
   * hace antes de proponer una escritura no se puntúan.
   */
  expectedArgs?: JsonObject;
  /** Por qué ese es el veredicto; queda en el informe cuando el caso falla. */
  note?: string;
  /** Solo en las acciones con vista previa: lo que la tarjeta debe enseñar. */
  expectedPreview?: AiEvaluationPreviewExpectation;
};

/** Un caso escrito sin lote: se lo pone el grupo al que pertenece. */
export type AiEvaluationCaseInput = Omit<AiEvaluationCase, 'lot'>;
