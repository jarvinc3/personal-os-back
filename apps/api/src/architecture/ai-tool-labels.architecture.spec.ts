import {
  FinanceAiCapabilities,
  FinanceEmailProductAiCapabilities,
} from '@personal-os/finance';
import {
  AiEmailAiCapabilities,
  AiEvidenceAiCapabilities,
  AiKnowledgeAiCapabilities,
  AiMemoriesAiCapabilities,
  AiSignalsAiCapabilities,
} from '@personal-os/intelligence';
import { NotificationsAiCapabilities } from '@personal-os/notifications';
import { UsersAiCapabilities } from '@personal-os/users';
// eslint-disable-next-line no-restricted-imports -- El registro de etiquetas no sale por el barrel y la paridad se comprueba contra él.
import { labelledCapabilities } from '../../../../packages/intelligence/src/capabilities/ai-tool-labels';

function registeredCapabilities(): readonly {
  id: string;
  effect: 'READ' | 'WRITE';
}[] {
  return [
    ...new FinanceAiCapabilities(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    ).describe(),
    ...new UsersAiCapabilities({} as never).describe(),
    ...new NotificationsAiCapabilities({} as never).describe(),
    ...new FinanceEmailProductAiCapabilities(
      {} as never,
      {} as never,
    ).describe(),
    ...new AiKnowledgeAiCapabilities(
      {} as never,
      {} as never,
      {} as never,
    ).describe(),
    ...new AiEmailAiCapabilities(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    ).describe(),
    ...new AiEvidenceAiCapabilities({} as never, {} as never).describe(),
    ...new AiMemoriesAiCapabilities({} as never, {} as never).describe(),
    ...new AiSignalsAiCapabilities({} as never, {} as never).describe(),
  ];
}

describe('Etiquetas de herramientas del agente', () => {
  it('toda capacidad registrada declara etiqueta y el mismo efecto', () => {
    const labelEffects = new Map(
      labelledCapabilities().map((entry) => [entry.capabilityId, entry.effect]),
    );

    for (const definition of registeredCapabilities()) {
      expect({
        id: definition.id,
        effect: labelEffects.get(definition.id),
      }).toEqual({ id: definition.id, effect: definition.effect });
    }
  });
});
