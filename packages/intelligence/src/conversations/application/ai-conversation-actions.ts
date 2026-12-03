type TimedMessage = { role: string; createdAt: Date };
type TimedAction = { createdAt: Date };

/**
 * Reparte las acciones en el primer mensaje del asistente guardado después de
 * crearlas. El turno se persiste al cerrar, así que una propuesta siempre cae
 * dentro de su propio turno y nunca en el siguiente. Las acciones sin mensaje
 * (turno que falló) no se muestran.
 */
export function groupActionsByAssistantMessage<TAction extends TimedAction>({
  messages,
  actions,
}: {
  messages: readonly TimedMessage[];
  actions: readonly TAction[];
}): (readonly TAction[] | null)[] {
  const groups: (TAction[] | null)[] = messages.map(() => null);
  for (const action of actions) {
    const index = messages.findIndex(
      (message) =>
        message.role === 'assistant' &&
        message.createdAt.getTime() >= action.createdAt.getTime(),
    );
    if (index === -1) {
      continue;
    }
    const group = groups[index] ?? [];
    group.push(action);
    groups[index] = group;
  }
  return groups;
}
