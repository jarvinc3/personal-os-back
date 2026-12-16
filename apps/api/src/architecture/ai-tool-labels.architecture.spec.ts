import { FinanceAiCapabilities } from '@personal-os/finance';
import {
  AiEvidenceAiCapabilities,
  AiKnowledgeAiCapabilities,
  AiMemoriesAiCapabilities,
  AiSignalsAiCapabilities,
} from '@personal-os/intelligence';
// eslint-disable-next-line no-restricted-imports -- El registro de etiquetas no sale por el barrel y la paridad se comprueba contra él.
import { labelledCapabilities } from '../../../../packages/intelligence/src/capabilities/ai-tool-labels';

function providers() {
  return [
    new FinanceAiCapabilities(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    ),
    new AiKnowledgeAiCapabilities({} as never, {} as never, {} as never),
    new AiEvidenceAiCapabilities({} as never, {} as never),
    new AiMemoriesAiCapabilities({} as never, {} as never),
    new AiSignalsAiCapabilities({} as never, {} as never),
  ];
}

describe('Etiquetas de herramientas del agente', () => {
  it('toda capacidad registrada declara etiqueta y el mismo efecto', () => {
    const labelEffects = new Map(
      labelledCapabilities().map((entry) => [entry.capabilityId, entry.effect]),
    );

    for (const definition of providers().flatMap((provider) =>
      provider.describe(),
    )) {
      expect({
        id: definition.id,
        effect: labelEffects.get(definition.id),
      }).toEqual({ id: definition.id, effect: definition.effect });
    }
  });
});
