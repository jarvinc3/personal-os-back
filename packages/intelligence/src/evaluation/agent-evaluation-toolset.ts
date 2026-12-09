import type {
  AiCapabilityDefinition,
  AiCapabilityDescriptor,
  AiToolSpec,
} from '@personal-os/contracts';

/**
 * El registro publica descriptores sin callbacks; aquí se hace lo mismo con las
 * definiciones que entrega un módulo, para no ejecutar nada en la evaluación.
 */
export function toEvaluationDescriptors({
  definitions,
}: {
  definitions: readonly AiCapabilityDefinition[];
}): readonly AiCapabilityDescriptor[] {
  return definitions.map((definition) => ({
    id: definition.id,
    moduleSlug: definition.moduleSlug,
    version: definition.version,
    ...(definition.title ? { title: definition.title } : {}),
    description: definition.description,
    inputSchema: definition.inputSchema,
    outputSchema: definition.outputSchema,
    effect: definition.effect,
    ...(definition.actionPolicy
      ? { actionPolicy: definition.actionPolicy }
      : {}),
    ...(definition.reversibility
      ? { reversibility: definition.reversibility }
      : {}),
    ...(definition.confirmation
      ? { confirmation: definition.confirmation }
      : {}),
    undoable: Boolean(definition.undo),
  }));
}

/**
 * La herramienta que ve el modelo, con la misma forma que arma el orquestador:
 * una escritura anuncia su política de acción en la descripción.
 */
export function toEvaluationToolSpec({
  descriptor,
}: {
  descriptor: AiCapabilityDescriptor;
}): AiToolSpec {
  const policyNote =
    descriptor.effect === 'WRITE'
      ? ` Política de acción: ${descriptor.actionPolicy ?? 'FORBIDDEN'}.`
      : '';
  return {
    name: descriptor.id,
    description: `${descriptor.description}${policyNote}`,
    parameters: descriptor.inputSchema,
    moduleSlug: descriptor.moduleSlug,
    effect: descriptor.effect,
    ...(descriptor.actionPolicy
      ? { actionPolicy: descriptor.actionPolicy }
      : {}),
  };
}
