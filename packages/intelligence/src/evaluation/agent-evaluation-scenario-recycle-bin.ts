import type { JsonObject } from '@personal-os/contracts';
import type { EvaluationReadResults } from './agent-evaluation-turn';

/** Ids de la papelera, la importación y la conciliación del escenario. */
export const EVALUATION_TRASH_ID = {
  transaccion: 'c6d7e8f9-a0b1-4ac2-8bd3-c2d3e4f56a7b',
  comercio: 'd7e8f9a0-b1c2-4bd3-9ce4-d3e4f56a7b8c',
  institucion: 'e8f9a0b1-c2d3-4ce4-8df5-e4f56a7b8c9d',
  prestamo: 'f9a0b1c2-d3e4-4df5-9ea6-f56a7b8c9da0',
  cuenta: 'a0b1c2d3-e4f5-4ea6-8fb7-a6b7c8d9e0f1',
} as const;

export const EVALUATION_STATEMENT_IMPORT_ID = {
  visa: '93a4b5c6-d7e8-4df9-9ea0-9fa0b1c2d3e4',
} as const;

export const EVALUATION_IMPORT_LINE_ID = {
  supermercado: 'a4b5c6d7-e8f9-4ea0-8fb1-a0b1c2d3e4f5',
  farmacia: 'b5c6d7e8-f9a0-4fb1-9ac2-b1c2d3e4f56a',
} as const;

/** Lo que la papelera devuelve: archivados completos y borrados con su fecha. */
export const RECYCLE_BIN_VIEW: JsonObject = {
  archived: [
    {
      type: 'institution',
      id: EVALUATION_TRASH_ID.institucion,
      label: 'Banco BHD',
      logoUrl: null,
    },
    {
      type: 'loan',
      id: EVALUATION_TRASH_ID.prestamo,
      label: 'Préstamo viejo',
      logoUrl: null,
    },
  ],
  items: [
    {
      type: 'transaction',
      id: EVALUATION_TRASH_ID.transaccion,
      label: 'Supermercado Nacional',
      logoUrl: null,
      deletedAt: '2026-12-08T14:00:00.000Z',
      sizeBytes: 512,
    },
    {
      type: 'merchant',
      id: EVALUATION_TRASH_ID.comercio,
      label: 'Farmacia Carol',
      logoUrl: null,
      deletedAt: '2026-12-07T09:30:00.000Z',
      sizeBytes: 480,
    },
  ],
  nextCursor: null,
  hasMore: false,
};

/** La importación analizada que la acción aplica, con sus líneas decididas. */
export const STATEMENT_IMPORT_VIEW: JsonObject = {
  id: EVALUATION_STATEMENT_IMPORT_ID.visa,
  status: 'READY',
  error: null,
  failureReason: null,
  target: {
    kind: 'CARD',
    id: '3a9f5e70-6b2c-4e18-a4d3-2b1c0f9e8d7c',
    name: 'Visa Popular',
    currency: 'DOP',
  },
  header: { currency: 'DOP', closingBalance: '18500.00' },
  period: { from: '2026-11-01', to: '2026-11-30' },
  counts: { lines: 3, credited: 0, debited: 3 },
  lines: [
    {
      id: EVALUATION_IMPORT_LINE_ID.supermercado,
      decision: 'CREATE',
      description: 'Supermercado Nacional',
      amount: '2600.00',
      currency: 'DOP',
      date: '2026-11-05',
    },
    {
      id: EVALUATION_IMPORT_LINE_ID.farmacia,
      decision: 'CREATE',
      description: 'Farmacia Carol',
      amount: '850.00',
      currency: 'DOP',
      date: '2026-11-08',
    },
    {
      id: 'c6d7e8f9-a0b1-4ac2-8bd3-c2d3e4f56a7c',
      decision: 'MATCH',
      description: 'Pago tarjeta',
      amount: '5000.00',
      currency: 'DOP',
      date: '2026-11-10',
    },
  ],
  extra: [],
  difference: '1500.00',
  adjustment: null,
  createdAt: '2026-12-01T10:00:00.000Z',
  appliedAt: null,
};

/** Lo que la lectura de la conciliación devuelve para la tarjeta Visa. */
export const RECONCILIATION_PREVIEW_VIEW: JsonObject = {
  kind: 'CARD',
  id: '3a9f5e70-6b2c-4e18-a4d3-2b1c0f9e8d7c',
  name: 'Visa Popular',
  currency: 'DOP',
  asOfDate: '2026-12-09',
  appBalance: '12500.00',
  realBalance: '14000.00',
  difference: '1500.00',
  adjustments: [],
};

/** Lecturas de la papelera y la conciliación del escenario. */
export const RECYCLE_BIN_READ_RESULTS: EvaluationReadResults = {
  finance_recycle_bin_list: () => ({ ...RECYCLE_BIN_VIEW }),
  finance_reconciliation_preview: () => ({ ...RECONCILIATION_PREVIEW_VIEW }),
};
