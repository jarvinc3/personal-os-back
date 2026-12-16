/** Las entidades de Finanzas que un `DELETE` manda a la papelera. */
export const DELETION_IMPACT_KIND = {
  account: 'account',
  budget: 'budget',
  card: 'card',
  category: 'category',
  institution: 'institution',
  loan: 'loan',
  merchant: 'merchant',
  receivable: 'receivable',
  savingsGoal: 'savingsGoal',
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
    /** Dependientes de una categor�a, un presupuesto, un comercio, un cobro o una meta. */
    categories?: number;
    budgets?: number;
    budgetAlerts?: number;
    payments?: number;
    contributions?: number;
    aliases?: number;
    patterns?: number;
    dismissals?: number;
  };
  /** Los primeros dependientes; el tope lo pone la tarjeta. */
  samples: readonly DeletionImpactSample[];
};

/** Cuántos registros se lleva el borrado, contando el principal. */
export function deletionImpactTotal(impact: DeletionImpact): number {
  const {
    accounts,
    cards,
    loans,
    transactions,
    installments,
    categories = 0,
    budgets = 0,
    budgetAlerts = 0,
    payments = 0,
    contributions = 0,
    aliases = 0,
    patterns = 0,
    dismissals = 0,
  } = impact.counts;
  return (
    1 +
    accounts +
    cards +
    loans +
    transactions +
    installments +
    categories +
    budgets +
    budgetAlerts +
    payments +
    contributions +
    aliases +
    patterns +
    dismissals
  );
}
