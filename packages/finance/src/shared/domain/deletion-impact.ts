/** Las entidades de Finanzas que un `DELETE` manda a la papelera. */
export const DELETION_IMPACT_KIND = {
  account: 'account',
  card: 'card',
  institution: 'institution',
  loan: 'loan',
  transaction: 'transaction',
} as const;

export type DeletionImpactKind =
  (typeof DELETION_IMPACT_KIND)[keyof typeof DELETION_IMPACT_KIND];

export const DELETION_IMPACT_KINDS: readonly DeletionImpactKind[] =
  Object.values(DELETION_IMPACT_KIND);

/** Un registro que el borrado se lleva, con el dato que lo identifica. */
export type DeletionImpactSample = {
  label: string;
  detail: string;
};

/**
 * Lo que un borrado se llevaría hoy: el registro y sus dependientes. Es la
 * misma lectura antes de proponer y antes de confirmar, así que la vista previa
 * y la comprobación de la confirmación no pueden divergir.
 */
export type DeletionImpact = {
  kind: DeletionImpactKind;
  id: string;
  /** Nombre del registro que se borra. */
  name: string;
  counts: {
    accounts: number;
    cards: number;
    loans: number;
    transactions: number;
    installments: number;
  };
  /** Los primeros dependientes; el tope lo pone la tarjeta. */
  samples: readonly DeletionImpactSample[];
};

/** Cuántos registros se lleva el borrado, contando el principal. */
export function deletionImpactTotal(impact: DeletionImpact): number {
  const { accounts, cards, loans, transactions, installments } = impact.counts;
  return 1 + accounts + cards + loans + transactions + installments;
}

export function isDeletionImpactKind(
  value: unknown,
): value is DeletionImpactKind {
  return (
    typeof value === 'string' &&
    (DELETION_IMPACT_KINDS as readonly string[]).includes(value)
  );
}
