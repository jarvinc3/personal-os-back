/** Estado y códigos del reporte de balance, compartidos por el servicio y sus respuestas. */

/** Si el reporte puede cuadrar todas sus líneas en la moneda base. */
export const BALANCE_SHEET_STATUS = {
  COMPLETE: 'COMPLETE',
  INCOMPLETE: 'INCOMPLETE',
} as const;

export type BalanceSheetStatus =
  (typeof BALANCE_SHEET_STATUS)[keyof typeof BALANCE_SHEET_STATUS];

/** Lo que impide cuadrar una línea del reporte. */
export const BALANCE_SHEET_ISSUE_CODE = {
  MISSING_CREDIT_LIMIT: 'MISSING_CREDIT_LIMIT',
  MISSING_RATE: 'MISSING_RATE',
} as const;

export type BalanceSheetIssueCode =
  (typeof BALANCE_SHEET_ISSUE_CODE)[keyof typeof BALANCE_SHEET_ISSUE_CODE];
