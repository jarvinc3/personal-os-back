import { questionsByAssistantMessage } from './ai-conversation-questions';
import {
  AI_QUESTION_STATUS,
  questionToolResult,
  type AiQuestionPayload,
} from './ai-question-rules';

const question: AiQuestionPayload = {
  prompt: '¿Con qué cuenta registro el gasto?',
  field: 'accountId',
  kind: 'entity',
  entityType: 'account',
  options: [
    { value: 'account-1', label: 'Efectivo' },
    { value: 'account-2', label: 'Ahorro' },
  ],
  allowFreeText: false,
};

function storedQuestion(answer?: string) {
  return {
    id: 'question-1',
    role: 'tool',
    content: questionToolResult({ question, ...(answer ? { answer } : {}) }),
  };
}

describe('questionsByAssistantMessage', () => {
  it('pega la pregunta al mensaje del asistente que la sigue', () => {
    const groups = questionsByAssistantMessage([
      { id: 'message-1', role: 'user', content: 'Registra un gasto de 200' },
      { id: 'message-2', role: 'assistant', content: '' },
      storedQuestion(),
      { id: 'message-4', role: 'assistant', content: question.prompt },
    ]);

    expect(groups).toEqual([
      null,
      null,
      null,
      {
        id: 'question-1',
        ...question,
        status: AI_QUESTION_STATUS.PENDING,
      },
    ]);
  });

  it('marca la pregunta respondida y conserva la respuesta', () => {
    const groups = questionsByAssistantMessage([
      { id: 'message-2', role: 'assistant', content: '' },
      storedQuestion('account-2'),
      { id: 'message-4', role: 'assistant', content: question.prompt },
      { id: 'message-5', role: 'user', content: 'account-2' },
    ]);

    expect(groups[2]).toMatchObject({
      id: 'question-1',
      status: AI_QUESTION_STATUS.ANSWERED,
      answer: 'account-2',
    });
    expect(groups[3]).toBeNull();
  });

  it('no muestra una fila que no es una pregunta', () => {
    const groups = questionsByAssistantMessage([
      { id: 'message-1', role: 'tool', content: '{"ok":true,"data":{}}' },
      { id: 'message-2', role: 'assistant', content: 'Listo' },
    ]);

    expect(groups).toEqual([null, null]);
  });

  it('no muestra una pregunta sin mensaje visible del asistente', () => {
    const groups = questionsByAssistantMessage([
      { id: 'message-2', role: 'assistant', content: '' },
      storedQuestion(),
    ]);

    expect(groups).toEqual([null, null]);
  });
});
