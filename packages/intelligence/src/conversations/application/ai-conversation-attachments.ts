type TimedMessage = { role: string; createdAt: Date };
type TimedItem = { createdAt: Date };

/**
 * Reparte lo que nace en un turno (acciones, propuestas de memoria) en el
 * primer mensaje del asistente guardado después de crearlo. El turno se
 * persiste al cerrar, así que siempre cae dentro de su propio turno y nunca en
 * el siguiente. Lo que no tiene mensaje (turno que falló) no se muestra.
 */
export function groupByAssistantMessage<TItem extends TimedItem>({
  messages,
  items,
}: {
  messages: readonly TimedMessage[];
  items: readonly TItem[];
}): (readonly TItem[] | null)[] {
  const groups: (TItem[] | null)[] = messages.map(() => null);
  for (const item of items) {
    const index = messages.findIndex(
      (message) =>
        message.role === 'assistant' &&
        message.createdAt.getTime() >= item.createdAt.getTime(),
    );
    if (index === -1) {
      continue;
    }
    const group = groups[index] ?? [];
    group.push(item);
    groups[index] = group;
  }
  return groups;
}
