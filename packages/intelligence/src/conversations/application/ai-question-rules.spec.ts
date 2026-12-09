import {
  AI_QUESTION_STATUS,
  AI_QUESTION_TOOL,
  AI_QUESTION_TOOL_ID,
  entityOptionsEmptyMessage,
  MAX_QUESTION_OPTIONS,
  QUESTION_ANSWER_REJECTION,
  questionAnswerRejection,
  questionToolResult,
  readQuestionPayload,
  readQuestionToolResult,
} from './ai-question-rules';

const choiceQuestion = {
  prompt: '¿Con qué cuenta registro el gasto?',
  field: 'accountId',
  kind: 'choice',
  options: [
    { value: 'account-1', label: 'Efectivo' },
    { value: 'account-2', label: 'Ahorro' },
  ],
  allowFreeText: false,
};

describe('AI_QUESTION_TOOL', () => {
  it('ofrece al modelo los tipos de entidad que el back resuelve', () => {
    expect(AI_QUESTION_TOOL.name).toBe(AI_QUESTION_TOOL_ID);
    expect(AI_QUESTION_TOOL.effect).toBe('READ');
    expect(
      (AI_QUESTION_TOOL.parameters.properties as Record<string, unknown>)
        .entityType,
    ).toMatchObject({ enum: ['account', 'card', 'category', 'institution'] });
  });
});

describe('readQuestionPayload', () => {
  it('acepta una pregunta de opciones y normaliza sus textos', () => {
    expect(
      readQuestionPayload({
        ...choiceQuestion,
        prompt: '  ¿Con qué   cuenta?  ',
      }),
    ).toEqual({
      question: {
        ...choiceQuestion,
        prompt: '¿Con qué cuenta?',
      },
    });
  });

  it('exige una frase corta, un campo en camelCase y un tipo conocido', () => {
    expect(
      readQuestionPayload({ ...choiceQuestion, prompt: 'a'.repeat(201) }),
    ).toEqual({ error: 'La pregunta debe ser una frase corta en español.' });
    expect(readQuestionPayload({ ...choiceQuestion, field: 'Cuenta' })).toEqual(
      {
        error:
          'El campo debe nombrar el dato en camelCase, por ejemplo accountId.',
      },
    );
    expect(readQuestionPayload({ ...choiceQuestion, kind: 'money' })).toEqual({
      error: 'El tipo debe ser choice, text, amount, date o entity.',
    });
  });

  it('una pregunta de entidad exige el tipo y conserva las opciones guardadas', () => {
    expect(
      readQuestionPayload({
        ...choiceQuestion,
        kind: 'entity',
        entityType: 'institution',
      }),
    ).toEqual({
      question: {
        ...choiceQuestion,
        kind: 'entity',
        entityType: 'institution',
      },
    });
    expect(readQuestionPayload({ ...choiceQuestion, kind: 'entity' })).toEqual({
      error:
        'Una pregunta de entidad necesita entityType: account, card, category o institution.',
    });
  });

  it('rechaza opciones sin value o label y más del tope', () => {
    expect(
      readQuestionPayload({
        ...choiceQuestion,
        options: [{ value: 'account-1' }],
      }),
    ).toEqual({
      error: `Las opciones deben traer value y label, y no pasar de ${MAX_QUESTION_OPTIONS}.`,
    });
    expect(
      readQuestionPayload({
        ...choiceQuestion,
        options: Array.from({ length: MAX_QUESTION_OPTIONS + 1 }, () => ({
          value: 'account-1',
          label: 'Efectivo',
        })),
      }),
    ).toEqual({
      error: `Las opciones deben traer value y label, y no pasar de ${MAX_QUESTION_OPTIONS}.`,
    });
  });
});

describe('readQuestionToolResult', () => {
  it('lee una pregunta pendiente con sus opciones', () => {
    const content = questionToolResult({ question: choiceQuestion });

    expect(readQuestionToolResult(content)).toEqual({
      question: choiceQuestion,
      status: AI_QUESTION_STATUS.PENDING,
    });
  });

  it('lee una pregunta respondida con su respuesta', () => {
    const content = questionToolResult({
      question: choiceQuestion,
      answer: 'account-2',
    });

    expect(readQuestionToolResult(content)).toEqual({
      question: choiceQuestion,
      status: AI_QUESTION_STATUS.ANSWERED,
      answer: 'account-2',
    });
  });

  it('no inventa una pregunta con contenido ilegible o sin estado', () => {
    expect(readQuestionToolResult('no es json')).toBeNull();
    expect(
      readQuestionToolResult(
        JSON.stringify({ ok: true, question: choiceQuestion }),
      ),
    ).toBeNull();
  });
});

describe('questionAnswerRejection', () => {
  const pending = {
    question: choiceQuestion,
    status: AI_QUESTION_STATUS.PENDING,
    hasLaterUserMessage: false,
  };

  it('acepta una de las opciones de una pregunta pendiente y vigente', () => {
    expect(
      questionAnswerRejection({ ...pending, answer: 'account-2' }),
    ).toBeNull();
  });

  it('rechaza una pregunta ya respondida', () => {
    expect(
      questionAnswerRejection({
        ...pending,
        status: AI_QUESTION_STATUS.ANSWERED,
        answer: 'account-2',
      }),
    ).toEqual({
      code: QUESTION_ANSWER_REJECTION.ALREADY_ANSWERED,
      message: 'Esta pregunta ya fue respondida.',
    });
  });

  it('rechaza una pregunta de un turno anterior', () => {
    expect(
      questionAnswerRejection({
        ...pending,
        hasLaterUserMessage: true,
        answer: 'account-2',
      }),
    ).toMatchObject({ code: QUESTION_ANSWER_REJECTION.NOT_LATEST });
  });

  it('rechaza un valor que no está entre las opciones, salvo texto libre', () => {
    expect(
      questionAnswerRejection({ ...pending, answer: 'cuenta-inventada' }),
    ).toEqual({
      code: QUESTION_ANSWER_REJECTION.NOT_AN_OPTION,
      message: 'La respuesta no es una de las opciones de la pregunta.',
    });
    expect(
      questionAnswerRejection({
        ...pending,
        question: { ...choiceQuestion, allowFreeText: true },
        answer: 'cuenta-inventada',
      }),
    ).toBeNull();
  });

  it('acepta texto libre cuando la pregunta no trae opciones', () => {
    expect(
      questionAnswerRejection({
        ...pending,
        question: { ...choiceQuestion, kind: 'amount', options: [] },
        answer: '200',
      }),
    ).toBeNull();
  });
});

describe('entityOptionsEmptyMessage', () => {
  it('nombra el dato que falta en plural femenino', () => {
    expect(entityOptionsEmptyMessage('account')).toBe(
      'No hay cuentas registradas para elegir.',
    );
    expect(entityOptionsEmptyMessage('institution')).toBe(
      'No hay instituciones registradas para elegir.',
    );
  });
});
