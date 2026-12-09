import { FinanceAiCapabilities } from '@personal-os/finance';
// eslint-disable-next-line no-restricted-imports -- El registro de etiquetas no sale por el barrel y la paridad se comprueba contra él.
import { labelledCapabilities } from '../../../../packages/intelligence/src/capabilities/ai-tool-labels';

function financeCapabilities(): FinanceAiCapabilities {
  return new FinanceAiCapabilities(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
}

describe('Etiquetas de herramientas del agente', () => {
  it('toda capacidad registrada declara etiqueta y el mismo efecto', () => {
    const labelEffects = new Map(
      labelledCapabilities().map((entry) => [entry.capabilityId, entry.effect]),
    );

    for (const definition of financeCapabilities().describe()) {
      expect({
        id: definition.id,
        effect: labelEffects.get(definition.id),
      }).toEqual({ id: definition.id, effect: definition.effect });
    }
  });
});
