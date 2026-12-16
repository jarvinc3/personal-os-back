import {
  createFinanceEvaluationFacade,
  FinanceAiCapabilities,
  type FinanceEvaluationPreviewData,
} from '@personal-os/finance';
import {
  AI_EVALUATION_SUITE,
  EVALUATION_KNOWLEDGE_COUNTS,
  EVALUATION_PREVIEW_INPUTS,
  previewsMatch,
} from '@personal-os/intelligence';
import type { AiCapabilityDefinition } from '@personal-os/contracts';
import { AiKnowledgeAiCapabilities } from '@personal-os/intelligence';

const CTX = {
  userId: 'evaluation-user',
  invocationId: 'evaluation-invocation',
  correlationId: 'evaluation-conversation',
};

function knowledgeCounts() {
  return {
    aiKnowledge: {
      count: () => Promise.resolve(EVALUATION_KNOWLEDGE_COUNTS.knowledge),
    },
    aiMemory: {
      count: () => Promise.resolve(EVALUATION_KNOWLEDGE_COUNTS.memories),
    },
    aiEmailMessage: {
      count: () => Promise.resolve(EVALUATION_KNOWLEDGE_COUNTS.messages),
    },
    aiConversation: {
      count: () => Promise.resolve(EVALUATION_KNOWLEDGE_COUNTS.conversations),
    },
    aiAction: {
      count: () => Promise.resolve(EVALUATION_KNOWLEDGE_COUNTS.actions),
    },
  };
}

function definitions(): readonly AiCapabilityDefinition[] {
  const facade = createFinanceEvaluationFacade(
    EVALUATION_PREVIEW_INPUTS as unknown as FinanceEvaluationPreviewData,
  );
  return [
    ...new FinanceAiCapabilities(
      {} as never,
      {} as never,
      {} as never,
      facade,
    ).describe(),
    ...new AiKnowledgeAiCapabilities(
      knowledgeCounts() as never,
      {} as never,
      {} as never,
    ).describe(),
  ];
}

describe('vistas previas del conjunto de evaluación', () => {
  it('la tarjeta calculada coincide con la que declara cada caso', async () => {
    const byId = new Map(
      definitions().map((definition) => [definition.id, definition]),
    );
    const mismatches: string[] = [];
    let graded = 0;

    for (const evaluationCase of AI_EVALUATION_SUITE) {
      if (!evaluationCase.expectedPreview || !evaluationCase.expectedTool) {
        continue;
      }
      const definition = byId.get(evaluationCase.expectedTool);
      if (!definition?.preview) {
        mismatches.push(
          `${evaluationCase.id}: ${evaluationCase.expectedTool} no declara vista previa`,
        );
        continue;
      }
      graded += 1;
      const actual = await definition.preview(
        CTX,
        evaluationCase.expectedArgs ?? {},
      );
      if (
        !previewsMatch({ expected: evaluationCase.expectedPreview, actual })
      ) {
        mismatches.push(`${evaluationCase.id}: ${JSON.stringify(actual)}`);
      }
    }

    console.log(`casos con vista previa: ${graded}`);
    expect(mismatches).toEqual([]);
  });
});
