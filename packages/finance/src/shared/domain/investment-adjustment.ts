import { INVESTMENT_ACCOUNT_TYPE } from './account-number';

export const INVESTMENT_ADJUSTMENT_KINDS = ['RETURN', 'LOSS'] as const;
export type InvestmentAdjustmentKind =
  (typeof INVESTMENT_ADJUSTMENT_KINDS)[number];

export const INVESTMENT_ADJUSTMENT_LABELS: Record<
  InvestmentAdjustmentKind,
  string
> = {
  RETURN: 'Rendimiento',
  LOSS: 'Pérdida',
};

export function isInvestmentAdjustmentKind(
  value: string | null | undefined,
): value is InvestmentAdjustmentKind {
  return value === 'RETURN' || value === 'LOSS';
}

export function isInvestmentAccountType(type: string | null | undefined) {
  return type === INVESTMENT_ACCOUNT_TYPE;
}

export const ADJUSTMENT_RETURN_NOT_ALLOWED = 'ADJUSTMENT_RETURN_NOT_ALLOWED';
export const ADJUSTMENT_RETURN_NOT_ALLOWED_MESSAGE =
  'Solo una cuenta de inversión puede marcar el ajuste como rendimiento o pérdida.';

export const ADJUSTMENT_RETURN_SIGN_MISMATCH =
  'ADJUSTMENT_RETURN_SIGN_MISMATCH';
export const ADJUSTMENT_RETURN_SIGN_MISMATCH_MESSAGE =
  'El rendimiento requiere un saldo mayor y la pérdida un saldo menor.';
