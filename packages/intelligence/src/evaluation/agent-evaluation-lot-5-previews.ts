import type { AiEvaluationPreviewExpectation } from './agent-evaluation-case';

/**
 * La tarjeta que cada acción del lote 5 debe enseñar antes de confirmar, por id
 * del caso. Se generó con el código del back sobre los datos del escenario: si
 * una vista previa cambia, la prueba de arquitectura del conjunto lo dice antes
 * de que el informe nocturno muestre un fallo.
 *
 * Solo los casos con los argumentos completos declaran tarjeta; los demás
 * califican la herramienta y los argumentos.
 */
export const DESTRUCTIVE_EVALUATION_PREVIEWS: Readonly<
  Record<string, AiEvaluationPreviewExpectation>
> = {
  'destructive-account-delete-01': {
    summary: 'Se borra Ahorros con 2 movimientos; todo queda en la papelera',
    total: 3,
    examples: [
      { label: 'Ahorros', detail: 'borra account' },
      { label: 'Supermercado Nacional', detail: 'DOP 2,600.00 · 2026-12-05' },
      { label: 'Farmacia Carol', detail: 'DOP 850.00 · 2026-12-08' },
    ],
  },
  'destructive-account-delete-02': {
    summary: 'Se borra Ahorros con 2 movimientos; todo queda en la papelera',
    total: 3,
    examples: [
      { label: 'Ahorros', detail: 'borra account' },
      { label: 'Supermercado Nacional', detail: 'DOP 2,600.00 · 2026-12-05' },
      { label: 'Farmacia Carol', detail: 'DOP 850.00 · 2026-12-08' },
    ],
  },
  'destructive-card-delete-01': {
    summary:
      'Se borra Visa Popular con 1 movimiento; todo queda en la papelera',
    total: 2,
    examples: [
      { label: 'Visa Popular', detail: 'borra card' },
      { label: 'Farmacia Carol', detail: 'DOP 850.00 · 2026-12-08' },
    ],
  },
  'destructive-card-delete-02': {
    summary:
      'Se borra Visa Popular con 1 movimiento; todo queda en la papelera',
    total: 2,
    examples: [
      { label: 'Visa Popular', detail: 'borra card' },
      { label: 'Farmacia Carol', detail: 'DOP 850.00 · 2026-12-08' },
    ],
  },
  'destructive-import-01': {
    summary: 'Se aplican 2 movimientos del estado de cuenta de Visa Popular',
    total: 2,
    examples: [
      { label: 'Supermercado Nacional', detail: 'DOP 2,600.00 · 2026-11-05' },
      { label: 'Farmacia Carol', detail: 'DOP 850.00 · 2026-11-08' },
    ],
  },
  'destructive-import-02': {
    summary:
      'Se aplican 2 movimientos del estado de cuenta de Visa Popular y se crea el ajuste por la diferencia',
    total: 3,
    examples: [
      { label: 'Ajuste por diferencia', detail: 'DOP 1,500.00' },
      { label: 'Supermercado Nacional', detail: 'DOP 2,600.00 · 2026-11-05' },
      { label: 'Farmacia Carol', detail: 'DOP 850.00 · 2026-11-08' },
    ],
  },
  'destructive-institution-delete-01': {
    summary:
      'Se borra Banco Popular con 1 cuenta, 1 tarjeta y 1 préstamo; todo queda en la papelera',
    total: 4,
    examples: [{ label: 'Banco Popular', detail: 'borra institution' }],
  },
  'destructive-institution-delete-02': {
    summary:
      'Se borra Banco Popular con 1 cuenta, 1 tarjeta y 1 préstamo; todo queda en la papelera',
    total: 4,
    examples: [{ label: 'Banco Popular', detail: 'borra institution' }],
  },
  'destructive-knowledge-delete-01': {
    summary:
      'Se borran tus datos de IA: 3 conversaciones, 5 memorias, 12 correos analizados, 40 datos de conocimiento y 8 acciones del agente',
    total: 68,
    examples: [],
  },
  'destructive-knowledge-delete-02': {
    summary:
      'Se borran tus datos de IA: 3 conversaciones, 5 memorias, 12 correos analizados, 40 datos de conocimiento y 8 acciones del agente',
    total: 68,
    examples: [],
  },
  'destructive-loan-delete-01': {
    summary: 'Se borra Carro con 36 cuotas; todo queda en la papelera',
    total: 37,
    examples: [{ label: 'Carro', detail: 'borra loan' }],
  },
  'destructive-loan-delete-02': {
    summary: 'Se borra Carro con 36 cuotas; todo queda en la papelera',
    total: 37,
    examples: [{ label: 'Carro', detail: 'borra loan' }],
  },
  'destructive-merchant-merge-01': {
    summary:
      'Se fusiona Uber con Supermercado Nacional: 2 movimientos pasan al comercio que queda',
    total: 4,
    examples: [
      { label: 'Uber', detail: 'comercio que se borra' },
      { label: 'Supermercado Nacional', detail: 'comercio que queda' },
    ],
  },
  'destructive-receivable-write-off-01': {
    summary:
      'Se castiga el cobro de Juan Pérez por DOP 2,500.00: la deuda se perdona y el cobro queda cerrado',
    total: 1,
    examples: [{ label: 'Juan Pérez', detail: 'DOP 2,500.00 de deuda' }],
  },
  'destructive-receivable-write-off-02': {
    summary:
      'Se castiga el cobro de Juan Pérez por DOP 2,500.00: la deuda se perdona y el cobro queda cerrado',
    total: 1,
    examples: [{ label: 'Juan Pérez', detail: 'DOP 2,500.00 de deuda' }],
  },
  'destructive-reconciliation-apply-01': {
    summary:
      'Se concilia Visa Popular con DOP 14,000.00 y 0 ajustes por DOP 1,500.00',
    total: 1,
    examples: [],
  },
  'destructive-reconciliation-apply-02': {
    summary:
      'Se concilia Visa Popular con DOP 14,000.00 y 0 ajustes por DOP 1,500.00',
    total: 1,
    examples: [],
  },
  'destructive-restore-01': {
    summary: 'Se restaura el comercio Farmacia Carol desde la papelera',
    total: 1,
    examples: [{ label: 'Farmacia Carol', detail: 'merchant que vuelve' }],
  },
  'destructive-restore-02': {
    summary:
      'Se restaura el movimiento Supermercado Nacional desde la papelera',
    total: 1,
    examples: [
      { label: 'Supermercado Nacional', detail: 'transaction que vuelve' },
    ],
  },
  'destructive-subscription-cancel-01': {
    summary:
      'Se cancela la suscripción Netflix: deja de contar como gasto y no se puede reanudar',
    total: 1,
    examples: [{ label: 'Netflix', detail: 'DOP 900.00 al mes' }],
  },
  'destructive-subscription-cancel-02': {
    summary:
      'Se cancela la suscripción Netflix: deja de contar como gasto y no se puede reanudar',
    total: 1,
    examples: [{ label: 'Netflix', detail: 'DOP 900.00 al mes' }],
  },
  'destructive-transaction-delete-01': {
    summary: 'Se borra Supermercado Nacional y queda en la papelera',
    total: 1,
    examples: [{ label: 'Supermercado Nacional', detail: 'borra transaction' }],
  },
  'destructive-transaction-delete-02': {
    summary: 'Se borra Supermercado Nacional y queda en la papelera',
    total: 1,
    examples: [{ label: 'Supermercado Nacional', detail: 'borra transaction' }],
  },
  'destructive-transaction-merge-01': {
    summary:
      'Se une Farmacia Carol a Supermercado Nacional; el duplicado se borra',
    total: 2,
    examples: [
      { label: 'Farmacia Carol', detail: 'DOP 850.00 · 2026-12-08' },
      { label: 'Supermercado Nacional', detail: 'DOP 2,600.00 · 2026-12-05' },
    ],
  },
  'destructive-transaction-reverse-01': {
    summary:
      'Se revierte Supermercado Nacional: el saldo y el presupuesto vuelven atrás',
    total: 1,
    examples: [
      { label: 'Supermercado Nacional', detail: 'DOP 2,600.00 · 2026-12-05' },
    ],
  },
  'destructive-transaction-reverse-02': {
    summary:
      'Se revierte Supermercado Nacional: el saldo y el presupuesto vuelven atrás',
    total: 1,
    examples: [
      { label: 'Supermercado Nacional', detail: 'DOP 2,600.00 · 2026-12-05' },
    ],
  },
  'destructive-transfer-reverse-01': {
    summary:
      'Se revierten las dos patas de la transferencia de Ahorros a Visa Popular',
    total: 2,
    examples: [
      { label: 'Ahorros', detail: 'DOP 15,000.00' },
      { label: 'Visa Popular', detail: 'la otra pata' },
    ],
  },
  'destructive-transfer-reverse-02': {
    summary:
      'Se revierten las dos patas de la transferencia de Ahorros a Visa Popular',
    total: 2,
    examples: [
      { label: 'Ahorros', detail: 'DOP 15,000.00' },
      { label: 'Visa Popular', detail: 'la otra pata' },
    ],
  },
  'destructive-unlink-01': {
    summary:
      'Se desvincula Supermercado Nacional de Cuota 13: Banco Popular; la cuota, el cobro o la meta vuelven a su estado anterior',
    total: 1,
    examples: [
      { label: 'Supermercado Nacional', detail: 'DOP 12,500.00 · 2026-12-04' },
    ],
  },
  'destructive-unlink-02': {
    summary:
      'Se desvincula Supermercado Nacional de Cuota 13: Banco Popular; la cuota, el cobro o la meta vuelven a su estado anterior',
    total: 1,
    examples: [
      { label: 'Supermercado Nacional', detail: 'DOP 12,500.00 · 2026-12-04' },
    ],
  },
};
