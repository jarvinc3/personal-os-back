import {
  readQuestionToolResult,
  type AiQuestionView,
} from './ai-question-rules';

type StoredQuestionMessage = {
  id: string;
  role: string;
  content: string;
};

/**
 * Reparte la pregunta de cada turno en el primer mensaje visible del asistente
 * que la sigue, igual que las llamadas de herramientas. Una fila sin pregunta
 * válida no se muestra: el historial no inventa preguntas.
 */
export function questionsByAssistantMessage(
  messages: readonly StoredQuestionMessage[],
): (AiQuestionView | null)[] {
  const groups: (AiQuestionView | null)[] = messages.map(() => null);
  messages.forEach((message, index) => {
    if (message.role !== 'tool') {
      return;
    }
    const stored = readQuestionToolResult(message.content);
    if (!stored) {
      return;
    }
    const target = messages.findIndex(
      (candidate, candidateIndex) =>
        candidateIndex > index &&
        candidate.role === 'assistant' &&
        candidate.content.length > 0,
    );
    if (target === -1) {
      return;
    }
    groups[target] = {
      id: message.id,
      ...stored.question,
      status: stored.status,
      ...(stored.answer ? { answer: stored.answer } : {}),
    };
  });
  return groups;
}
