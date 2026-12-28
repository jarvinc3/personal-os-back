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
  kind: string | null | undefined,
): kind is InvestmentAdjustmentKind {
  return INVESTMENT_ADJUSTMENT_KINDS.some((candidate) => candidate === kind);
}

export function isInvestmentAccountType(
  type: string | null | undefined,
): boolean {
  return type === INVESTMENT_ACCOUNT_TYPE;
}

export const ADJUSTMENT_RETURN_NOT_ALLOWED = 'ADJUSTMENT_RETURN_NOT_ALLOWED';
export const ADJUSTMENT_RETURN_NOT_ALLOWED_MESSAGE =
  'Solo una cuenta de inversión puede marcar el ajuste como rendimiento o pérdida.';

export const ADJUSTMENT_RETURN_SIGN_MISMATCH =
  'ADJUSTMENT_RETURN_SIGN_MISMATCH';
export const ADJUSTMENT_RETURN_SIGN_MISMATCH_MESSAGE =
  'El rendimiento requiere un saldo mayor y la pérdida un saldo menor.';
