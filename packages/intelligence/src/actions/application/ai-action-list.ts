/** Estados del historial que puede filtrar el dueño. */
export const AI_ACTION_LIST_STATES = [
  'pending',
  'applied',
  'failed',
  'cancelled',
  'undone',
] as const;

export type AiActionListState = (typeof AI_ACTION_LIST_STATES)[number];

/** Filtros del historial; las fechas se aplican a `createdAt`, inclusivas. */
export type AiActionListFilters = {
  module?: string;
  state?: AiActionListState;
  from?: Date;
  to?: Date;
};

/** Página pedida al repositorio: el límite de la página y su cursor. */
export type AiActionListQuery = AiActionListFilters & {
  limit: number;
  after: { createdAt: Date; id: string } | null;
};
