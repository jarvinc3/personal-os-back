import {
  AI_ENTITY_OPTION_TYPES,
  type AiChoiceOption,
  type AiEntityOptionType,
  type AiToolSpec,
  type JsonObject,
} from '@personal-os/contracts';

/** Herramienta incorporada: el agente pide el dato que le falta y espera. */
export const AI_QUESTION_TOOL_ID = 'ask_user';

export const AI_QUESTION_KIND = {
  CHOICE: 'choice',
  TEXT: 'text',
  AMOUNT: 'amount',
  DATE: 'date',
  ENTITY: 'entity',
} as const;
export type AiQuestionKind =
  (typeof AI_QUESTION_KIND)[keyof typeof AI_QUESTION_KIND];
export const AI_QUESTION_KINDS = Object.values(AI_QUESTION_KIND);

/** Una pregunta pendiente espera la respuesta; respondida es de solo lectura. */
export const AI_QUESTION_STATUS = {
  PENDING: 'PENDING',
  ANSWERED: 'ANSWERED',
} as const;
export type AiQuestionStatus =
  (typeof AI_QUESTION_STATUS)[keyof typeof AI_QUESTION_STATUS];
export const AI_QUESTION_STATUSES = Object.values(AI_QUESTION_STATUS);

/** Motivos de rechazo de una respuesta, para que el cliente sepa qué pasó. */
export const QUESTION_ANSWER_REJECTION = {
  ALREADY_ANSWERED: 'QUESTION_ALREADY_ANSWERED',
  NOT_LATEST: 'QUESTION_NOT_LATEST',
  NOT_AN_OPTION: 'QUESTION_ANSWER_NOT_AN_OPTION',
} as const;
export type QuestionAnswerRejectionCode =
  (typeof QUESTION_ANSWER_REJECTION)[keyof typeof QUESTION_ANSWER_REJECTION];

/** Códigos que el modelo recibe cuando su pregunta no se pudo armar. */
export const QUESTION_TOOL_ERROR = {
  REJECTED: 'QUESTION_REJECTED',
  WITHOUT_OPTIONS: 'QUESTION_WITHOUT_OPTIONS',
} as const;

export const MAX_QUESTION_OPTIONS = 20;
export const MAX_QUESTION_PROMPT_CHARS = 200;
export const MAX_QUESTION_OPTION_VALUE_CHARS = 200;
export const MAX_QUESTION_OPTION_LABEL_CHARS = 80;

const QUESTION_FIELD_PATTERN = /^[a-z][A-Za-z0-9]{0,59}$/;

/** Lo que el agente pregunta y lo que el cliente necesita para pintarlo. */
export type AiQuestionPayload = {
  prompt: string;
  field: string;
  kind: AiQuestionKind;
  entityType?: AiEntityOptionType;
  options: readonly AiChoiceOption[];
  allowFreeText: boolean;
};

/** La pregunta guardada: sumada a lo anterior, su identidad y su estado. */
export type AiQuestionView = AiQuestionPayload & {
  id: string;
  status: AiQuestionStatus;
  answer?: string;
};

export type QuestionAnswerRejection = {
  code: QuestionAnswerRejectionCode;
  message: string;
};

const ENTITY_OPTION_NOUN: Record<AiEntityOptionType, string> = {
  account: 'cuentas',
  card: 'tarjetas',
  category: 'categorías',
  institution: 'instituciones',
};

export const AI_QUESTION_TOOL: AiToolSpec = {
  name: AI_QUESTION_TOOL_ID,
  description:
    'Pide al usuario el dato que falta y termina el turno. Úsala solo cuando el dato no esté en la conversación ni en sus valores por defecto. Con kind entity las opciones salen de sus propias cuentas, tarjetas, categorías o instituciones.',
  parameters: {
    type: 'object',
    properties: {
      prompt: {
        type: 'string',
        description: 'La pregunta, en español y en una frase corta.',
      },
      field: {
        type: 'string',
        description: 'El dato que falta, en camelCase: accountId, amount…',
      },
      kind: {
        type: 'string',
        enum: [...AI_QUESTION_KINDS],
        description:
          'choice para elegir, entity para una cuenta o categoría, text, amount o date.',
      },
      entityType: {
        type: 'string',
        enum: [...AI_ENTITY_OPTION_TYPES],
        description: 'Solo con kind entity: el tipo de dato del usuario.',
      },
      options: {
        type: 'array',
        maxItems: MAX_QUESTION_OPTIONS,
        items: {
          type: 'object',
          properties: {
            value: { type: 'string', description: 'Lo que vuelve al elegir.' },
            label: { type: 'string', description: 'Lo que el usuario lee.' },
          },
          required: ['value', 'label'],
        },
        description:
          'Solo para choice, text, amount o date. Con entity las arma el sistema.',
      },
      allowFreeText: {
        type: 'boolean',
        description:
          'Si además de las opciones se puede escribir la respuesta.',
      },
    },
    required: ['prompt', 'field', 'kind'],
  },
  moduleSlug: 'intelligence',
  effect: 'READ',
};

/** Una sola línea, sin espacios de sobra. */
function readText(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const text = value.trim().replace(/\s+/g, ' ');
  return text || null;
}

function isQuestionKind(value: unknown): value is AiQuestionKind {
  return AI_QUESTION_KINDS.some((kind) => kind === value);
}

function readEntityType(value: unknown): AiEntityOptionType | null {
  return (
    AI_ENTITY_OPTION_TYPES.find((entityType) => entityType === value) ?? null
  );
}

function readOption(value: unknown): AiChoiceOption | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const candidate = value as Record<string, unknown>;
  const optionValue = readText(candidate.value);
  const label = readText(candidate.label);
  if (
    !optionValue ||
    !label ||
    optionValue.length > MAX_QUESTION_OPTION_VALUE_CHARS ||
    label.length > MAX_QUESTION_OPTION_LABEL_CHARS
  ) {
    return null;
  }
  return { value: optionValue, label };
}

/** Opciones escritas por el modelo; `undefined` se lee como ninguna. */
function readOptions(value: unknown): readonly AiChoiceOption[] | null {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value) || value.length > MAX_QUESTION_OPTIONS) {
    return null;
  }
  const options: AiChoiceOption[] = [];
  for (const candidate of value) {
    const option = readOption(candidate);
    if (!option) {
      return null;
    }
    options.push(option);
  }
  return options;
}

const QUESTION_OPTIONS_ERROR = `Las opciones deben traer value y label, y no pasar de ${MAX_QUESTION_OPTIONS}.`;

/** Una pregunta de entidad exige su tipo; las opciones las arma el back. */
function readEntityQuestion({
  args,
  prompt,
  field,
  allowFreeText,
}: {
  args: JsonObject;
  prompt: string;
  field: string;
  allowFreeText: boolean;
}): { question: AiQuestionPayload } | { error: string } {
  const entityType = readEntityType(args.entityType);
  if (!entityType) {
    return {
      error:
        'Una pregunta de entidad necesita entityType: account, card, category o institution.',
    };
  }
  const options = readOptions(args.options);
  if (options === null) {
    return { error: QUESTION_OPTIONS_ERROR };
  }
  return {
    question: {
      prompt,
      field,
      kind: AI_QUESTION_KIND.ENTITY,
      entityType,
      options,
      allowFreeText,
    },
  };
}

/**
 * Una sola validación para los argumentos del modelo y para la pregunta
 * guardada: lo que no cumple se devuelve con el motivo en español.
 */
export function readQuestionPayload(
  value: unknown,
): { question: AiQuestionPayload } | { error: string } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { error: 'La pregunta debe ser un objeto.' };
  }
  const args = value as JsonObject;
  const prompt = readText(args.prompt);
  if (!prompt || prompt.length > MAX_QUESTION_PROMPT_CHARS) {
    return { error: 'La pregunta debe ser una frase corta en español.' };
  }
  const field = typeof args.field === 'string' ? args.field.trim() : '';
  if (!QUESTION_FIELD_PATTERN.test(field)) {
    return {
      error:
        'El campo debe nombrar el dato en camelCase, por ejemplo accountId.',
    };
  }
  if (!isQuestionKind(args.kind)) {
    return { error: 'El tipo debe ser choice, text, amount, date o entity.' };
  }
  const allowFreeText = args.allowFreeText === true;
  if (args.kind === AI_QUESTION_KIND.ENTITY) {
    return readEntityQuestion({ args, prompt, field, allowFreeText });
  }
  const options = readOptions(args.options);
  if (options === null) {
    return { error: QUESTION_OPTIONS_ERROR };
  }
  return {
    question: { prompt, field, kind: args.kind, options, allowFreeText },
  };
}

/** Lo que el modelo recibe como resultado de `ask_user`. */
export function questionToolResult({
  question,
  answer,
}: {
  question: AiQuestionPayload;
  answer?: string;
}): string {
  const answered = answer !== undefined;
  return JSON.stringify({
    ok: true,
    status: answered ? AI_QUESTION_STATUS.ANSWERED : AI_QUESTION_STATUS.PENDING,
    question,
    ...(answered ? { answer } : {}),
  });
}

export function questionErrorToolResult({
  code,
  message,
}: {
  code: string;
  message: string;
}): string {
  return JSON.stringify({ ok: false, error: code, message });
}

export type StoredQuestionResult = {
  question: AiQuestionPayload;
  status: AiQuestionStatus;
  answer?: string;
};

/** Guarda el resultado del parseo con su motivo, sin esconder el fallo. */
function readStoredJson(
  content: string,
): { value: unknown } | { error: string } {
  try {
    return { value: JSON.parse(content) };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Contenido ilegible',
    };
  }
}

function readQuestionStatus(value: unknown): AiQuestionStatus | null {
  if (value === AI_QUESTION_STATUS.ANSWERED) {
    return AI_QUESTION_STATUS.ANSWERED;
  }
  if (value === AI_QUESTION_STATUS.PENDING) {
    return AI_QUESTION_STATUS.PENDING;
  }
  return null;
}

/** La pregunta guardada en el turno; un contenido ilegible no es una pregunta. */
export function readQuestionToolResult(
  content: string,
): StoredQuestionResult | null {
  const parsed = readStoredJson(content);
  if ('error' in parsed) {
    return null;
  }
  const record = parsed.value;
  if (typeof record !== 'object' || record === null || Array.isArray(record)) {
    return null;
  }
  const stored = record as Record<string, unknown>;
  const status = readQuestionStatus(stored.status);
  if (!status) {
    return null;
  }
  const read = readQuestionPayload(stored.question);
  if ('error' in read) {
    return null;
  }
  const answer = readText(stored.answer);
  return { question: read.question, status, ...(answer ? { answer } : {}) };
}

/** El usuario no tiene ese tipo de entidad: se le pide como texto libre. */
export function entityOptionsEmptyMessage(
  entityType: AiEntityOptionType,
): string {
  return `No hay ${ENTITY_OPTION_NOUN[entityType]} registradas para elegir.`;
}

/**
 * Motivo en español cuando la respuesta no se puede aplicar; null si vale.
 * Una pregunta respondida, de un turno anterior o con una opción que no es suya
 * se rechaza antes de ejecutar nada.
 */
export function questionAnswerRejection({
  question,
  status,
  answer,
  hasLaterUserMessage,
}: {
  question: AiQuestionPayload;
  status: AiQuestionStatus;
  answer: string;
  hasLaterUserMessage: boolean;
}): QuestionAnswerRejection | null {
  if (status === AI_QUESTION_STATUS.ANSWERED) {
    return {
      code: QUESTION_ANSWER_REJECTION.ALREADY_ANSWERED,
      message: 'Esta pregunta ya fue respondida.',
    };
  }
  if (hasLaterUserMessage) {
    return {
      code: QUESTION_ANSWER_REJECTION.NOT_LATEST,
      message:
        'La pregunta ya no está vigente: escribe el dato en un mensaje nuevo.',
    };
  }
  if (
    !question.allowFreeText &&
    question.options.length > 0 &&
    !question.options.some((option) => option.value === answer)
  ) {
    return {
      code: QUESTION_ANSWER_REJECTION.NOT_AN_OPTION,
      message: 'La respuesta no es una de las opciones de la pregunta.',
    };
  }
  return null;
}
