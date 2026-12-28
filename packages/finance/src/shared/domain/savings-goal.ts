export const SAVINGS_GOAL_MODES = ['EARMARK', 'DEDICATED'] as const;
export type SavingsGoalMode = (typeof SAVINGS_GOAL_MODES)[number];

export const DEDICATED_GOAL_ACCOUNT_TYPES = ['INVESTMENT', 'SAVINGS'] as const;

export function isDedicatedGoalAccountType(type: string): boolean {
  return DEDICATED_GOAL_ACCOUNT_TYPES.some((allowed) => allowed === type);
}

export const GOAL_ACCOUNT_REQUIRED = 'GOAL_ACCOUNT_REQUIRED';
export const GOAL_ACCOUNT_REQUIRED_MESSAGE =
  'Elige la cuenta donde guardas este dinero.';

export const DEDICATED_ACCOUNT_TYPE_NOT_ALLOWED =
  'DEDICATED_ACCOUNT_TYPE_NOT_ALLOWED';
export const DEDICATED_ACCOUNT_TYPE_NOT_ALLOWED_MESSAGE =
  'Solo puedes dedicar una cuenta de inversión o de ahorros.';

export const ACCOUNT_HAS_DEDICATED_GOAL = 'ACCOUNT_HAS_DEDICATED_GOAL';
export const ACCOUNT_HAS_DEDICATED_GOAL_MESSAGE =
  'Esta cuenta ya tiene una meta dedicada.';

export const ACCOUNT_HAS_EARMARK_GOALS = 'ACCOUNT_HAS_EARMARK_GOALS';
export const ACCOUNT_HAS_EARMARK_GOALS_MESSAGE =
  'Esta cuenta ya tiene metas de ahorro. Elimínalas antes de dedicarla.';

export const GOAL_MODE_NOT_CHANGEABLE = 'GOAL_MODE_NOT_CHANGEABLE';
export const GOAL_MODE_NOT_CHANGEABLE_MESSAGE =
  'El modo de una meta no se cambia. Elimínala y crea una nueva.';

export const GOAL_DEDICATED_USES_ACCOUNT_BALANCE =
  'GOAL_DEDICATED_USES_ACCOUNT_BALANCE';
export const GOAL_DEDICATED_USES_ACCOUNT_BALANCE_MESSAGE =
  'Esta meta sigue el saldo de la cuenta. Mueve el dinero con una transferencia.';

export const EARMARK_EXCEEDS_BALANCE = 'EARMARK_EXCEEDS_BALANCE';
export const EARMARK_EXCEEDS_BALANCE_MESSAGE =
  'No tienes suficiente saldo libre en la cuenta.';

export const GOAL_NOT_FOUND = 'GOAL_NOT_FOUND';
export const GOAL_NOT_FOUND_MESSAGE = 'No encontramos la meta.';

export const GOAL_WITHDRAWAL_EXCEEDS_AVAILABLE =
  'GOAL_WITHDRAWAL_EXCEEDS_AVAILABLE';
export const GOAL_WITHDRAWAL_EXCEEDS_AVAILABLE_MESSAGE =
  'El retiro supera el dinero disponible en la meta.';

export const GOAL_WITHDRAWAL_ACCOUNT_REQUIRED =
  'GOAL_WITHDRAWAL_ACCOUNT_REQUIRED';
export const GOAL_WITHDRAWAL_ACCOUNT_REQUIRED_MESSAGE =
  'Elige la cuenta que recibe el dinero.';

export const ACCOUNT_HAS_GOAL_MONEY = 'ACCOUNT_HAS_GOAL_MONEY';
export const ACCOUNT_HAS_GOAL_MONEY_MESSAGE =
  'La cuenta tiene dinero apartado en una meta de ahorro. Retíralo antes de archivarla o eliminarla.';
