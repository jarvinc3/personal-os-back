import { FinanceAiCapabilities } from '@personal-os/finance';
import {
  AI_EVALUATION_QUESTION_TOOL_ID,
  AI_EVALUATION_SUITE,
} from '@personal-os/intelligence';

/**
 * Solo se leen las definiciones registradas; los manejadores no se ejecutan.
 * Si un id cambia en el registro, el conjunto de evaluación deja de medir algo y
 * esta prueba lo dice antes de que el informe muestre un cero raro.
 */
function registeredCapabilityIds(): ReadonlySet<string> {
  const finance = new FinanceAiCapabilities(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return new Set(finance.describe().map((definition) => definition.id));
}

function declaredToolIds(): string[] {
  return AI_EVALUATION_SUITE.flatMap((evaluationCase) => [
    ...(evaluationCase.expectedTool ? [evaluationCase.expectedTool] : []),
    ...(evaluationCase.acceptableTools ?? []),
  ]);
}

describe('Conjunto de evaluación del agente (#632)', () => {
  const registered = registeredCapabilityIds();

  it('solo pide herramientas que el registro conoce', () => {
    const unknown = [...new Set(declaredToolIds())].filter(
      (toolId) =>
        toolId !== AI_EVALUATION_QUESTION_TOOL_ID && !registered.has(toolId),
    );

    expect(unknown).toEqual([]);
  });

  it('no declara casos de un módulo sin capacidades registradas', () => {
    const moduleSlugs = new Set(
      AI_EVALUATION_SUITE.map((evaluationCase) => evaluationCase.moduleSlug),
    );

    expect([...moduleSlugs]).toEqual(['finance']);
  });
});
