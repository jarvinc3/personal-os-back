import {
  createFinanceEvaluationFacade,
  FinanceAiCapabilities,
  FinanceEmailProductAiCapabilities,
  FinanceSettingsAiCapabilities,
  type FinanceEvaluationPreviewData,
} from '@personal-os/finance';
import {
  AI_EVALUATION_CASE_GROUPS,
  AI_EVALUATION_LOTS,
  AI_EVALUATION_QUESTION_TOOL_ID,
  AI_EVALUATION_SUITE,
  AiEmailAiCapabilities,
  AiEvidenceAiCapabilities,
  AiKnowledgeAiCapabilities,
  AiMemoriesAiCapabilities,
  AiSignalsAiCapabilities,
  EVALUATION_KNOWLEDGE_COUNTS,
  EVALUATION_PREVIEW_INPUTS,
} from '@personal-os/intelligence';
import { NotificationsAiCapabilities } from '@personal-os/notifications';
import { UsersAiCapabilities } from '@personal-os/users';

/** La misma fachada que arma la evaluación: sin base y sin escribir. */
function evaluationFacade() {
  return createFinanceEvaluationFacade(
    EVALUATION_PREVIEW_INPUTS as unknown as FinanceEvaluationPreviewData,
  );
}

function knowledgeCounts() {
  const count = (value: number) => ({ count: () => Promise.resolve(value) });
  return {
    aiKnowledge: count(EVALUATION_KNOWLEDGE_COUNTS.knowledge),
    aiMemory: count(EVALUATION_KNOWLEDGE_COUNTS.memories),
    aiEmailMessage: count(EVALUATION_KNOWLEDGE_COUNTS.messages),
    aiConversation: count(EVALUATION_KNOWLEDGE_COUNTS.conversations),
    aiAction: count(EVALUATION_KNOWLEDGE_COUNTS.actions),
  };
}

/**
 * Solo se leen las definiciones registradas; los manejadores no se ejecutan.
 * Si un id cambia en el registro, el conjunto de evaluación deja de medir algo y
 * esta prueba lo dice antes de que el informe muestre un cero raro.
 */
function registeredCapabilityIds(): ReadonlySet<string> {
  const providers = [
    new FinanceAiCapabilities(
      {} as never,
      {} as never,
      {} as never,
      evaluationFacade(),
    ),
    new FinanceEmailProductAiCapabilities({} as never, {} as never),
    new FinanceSettingsAiCapabilities({} as never, {} as never),
    new UsersAiCapabilities({} as never),
    new NotificationsAiCapabilities({} as never),
    new AiKnowledgeAiCapabilities(
      knowledgeCounts() as never,
      {} as never,
      {} as never,
    ),
    new AiEmailAiCapabilities(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    ),
    new AiEvidenceAiCapabilities({} as never, {} as never),
    new AiMemoriesAiCapabilities({} as never, {} as never),
    new AiSignalsAiCapabilities({} as never, {} as never),
  ];
  return new Set(
    providers.flatMap((provider) =>
      provider.describe().map((definition) => definition.id),
    ),
  );
}

function declaredToolIds(): string[] {
  return AI_EVALUATION_SUITE.flatMap((evaluationCase) => [
    ...(evaluationCase.expectedTool ? [evaluationCase.expectedTool] : []),
    ...(evaluationCase.acceptableTools ?? []),
  ]);
}

describe('Conjunto de evaluación del agente (#632, #661)', () => {
  const registered = registeredCapabilityIds();

  it('solo pide herramientas que el registro conoce', () => {
    const unknown = [...new Set(declaredToolIds())].filter(
      (toolId) =>
        toolId !== AI_EVALUATION_QUESTION_TOOL_ID && !registered.has(toolId),
    );

    expect(unknown).toEqual([]);
  });

  it('declara cada lote con casos y sin repetir tipos de pedido vacíos', () => {
    expect(AI_EVALUATION_CASE_GROUPS.map((group) => group.lot)).toEqual([
      ...AI_EVALUATION_LOTS,
    ]);
    for (const group of AI_EVALUATION_CASE_GROUPS) {
      expect({
        lot: group.lot,
        cases: group.cases.length > 0,
      }).toEqual({ lot: group.lot, cases: true });
    }
  });

  it('mide cada capacidad con al menos dos casos', () => {
    const counts = new Map<string, number>();
    for (const toolId of declaredToolIds()) {
      counts.set(toolId, (counts.get(toolId) ?? 0) + 1);
    }
    const thin = [...counts.entries()]
      .filter(
        ([toolId, total]) =>
          toolId !== AI_EVALUATION_QUESTION_TOOL_ID && total < 2,
      )
      .map(([toolId, total]) => `${toolId}: ${total}`);

    expect(thin).toEqual([]);
  });

  it('cubre todas las capacidades registradas', () => {
    const measured = new Set(declaredToolIds());
    const uncovered = [...registered].filter(
      (capabilityId) => !measured.has(capabilityId),
    );

    expect(uncovered).toEqual([]);
  });

  it('declara las vistas previas del lote 5 con argumentos que alcanzan', () => {
    const previewed = AI_EVALUATION_SUITE.filter(
      (evaluationCase) => evaluationCase.expectedPreview,
    );

    expect(
      previewed.filter((evaluationCase) => evaluationCase.lot !== 5),
    ).toEqual([]);
    expect(previewed.length).toBeGreaterThan(0);
  });
});
