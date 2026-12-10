import type { BankEmailEvaluationCase } from './bank-email-evaluation-case';

const PILOT = 'packages/intelligence/test/fixtures/bhd-emails/pilot-v6-20.json';
const EVALUATION_FIXTURES =
  'packages/intelligence/test/fixtures/bank-email-evaluation';

/**
 * Conjunto versionado de correos anonimizados. Los casos de BHD salen del
 * piloto v6, que ya usa titular, tarjeta y comercio ficticios. Los de Popular
 * y Qik son copias anonimizadas de los fixtures de Finanzas: nombres, montos y
 * referencias se reemplazaron por valores de prueba. No se usan correos de
 * usuarios reales.
 */
export const BANK_EMAIL_EVALUATION_CASES: readonly BankEmailEvaluationCase[] = [
  {
    id: 'bhd-card-purchase',
    bank: 'BHD',
    fixture: PILOT,
    emailIndex: 0,
    expected: {
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
      transaction: {
        movementClass: 'PURCHASE',
        direction: 'DEBIT',
        amount: 59.99,
        currency: 'USD',
        transactionDate: '2026-11-08T08:05:00.000Z',
        merchant: 'COMERCIO DE PRUEBA',
        last4: '1111',
      },
    },
  },
  {
    id: 'bhd-statement-available',
    bank: 'BHD',
    fixture: PILOT,
    emailIndex: 1,
    expected: {
      relevance: true,
      semanticType: 'FIN_STATEMENT_NOTICE',
      routes: ['FINANCE'],
    },
  },
  {
    id: 'bhd-card-refund',
    bank: 'BHD',
    fixture: PILOT,
    emailIndex: 4,
    expected: {
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
      transaction: {
        movementClass: 'REFUND',
        direction: 'CREDIT',
        amount: 138.79,
        currency: 'DOP',
        transactionDate: '2026-11-06T19:24:00.000Z',
        last4: '1111',
      },
    },
  },
  {
    id: 'bhd-marketing',
    bank: 'BHD',
    fixture: PILOT,
    emailIndex: 7,
    expected: {
      relevance: false,
      semanticType: 'MARKETING',
      routes: [],
    },
  },
  {
    id: 'bhd-transfer-out',
    bank: 'BHD',
    fixture: PILOT,
    emailIndex: 9,
    expected: {
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
      transaction: {
        movementClass: 'TRANSFER_OUT',
        direction: 'TRANSFER',
        amount: 500,
        currency: 'DOP',
        transactionDate: '2026-11-06T16:49:00.000Z',
        accountNumberLast4: '1111',
      },
    },
  },
  {
    id: 'bhd-transfer-in',
    bank: 'BHD',
    fixture: PILOT,
    emailIndex: 10,
    expected: {
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
      transaction: {
        movementClass: 'TRANSFER_IN',
        direction: 'TRANSFER',
        amount: 500,
        currency: 'DOP',
        transactionDate: '2026-11-06T16:47:00.000Z',
        accountNumberLast4: '1111',
      },
    },
  },
  {
    id: 'bhd-service-payment',
    bank: 'BHD',
    fixture: `${EVALUATION_FIXTURES}/bhd/pago-servicio.json`,
    expected: {
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
      transaction: {
        movementClass: 'OTHER',
        direction: 'DEBIT',
        amount: 100,
        currency: 'DOP',
        transactionDate: '2026-10-01T14:24:00.000Z',
        merchant: 'ALTICE MOVIL',
        accountNumberLast4: '5873',
      },
    },
  },
  {
    id: 'popular-payroll-v1',
    bank: 'POPULAR',
    fixture: `${EVALUATION_FIXTURES}/popular/deposito-nomina-v1.json`,
    expected: {
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
      transaction: {
        movementClass: 'PAYROLL',
        direction: 'CREDIT',
        transactionDate: '2026-07-15T00:00:00.000Z',
        accountNumberLast4: '3447',
      },
    },
  },
  {
    id: 'popular-payroll-v2-without-date',
    bank: 'POPULAR',
    fixture: `${EVALUATION_FIXTURES}/popular/deposito-nomina-v2.json`,
    expected: {
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
      transaction: {
        movementClass: 'PAYROLL',
        direction: 'CREDIT',
        accountNumberLast4: '3447',
      },
    },
  },
  {
    id: 'popular-instant-transfer',
    bank: 'POPULAR',
    fixture: `${EVALUATION_FIXTURES}/popular/pagos-al-instante-enviada.json`,
    expected: {
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
      transaction: {
        movementClass: 'TRANSFER_OUT',
        direction: 'TRANSFER',
        amount: 100,
        currency: 'DOP',
        transactionDate: '2026-10-12T00:00:00.000Z',
        merchant: 'BENEFICIARIO DE PRUEBA',
      },
    },
  },
  {
    id: 'popular-atm-withdrawal',
    bank: 'POPULAR',
    fixture: `${EVALUATION_FIXTURES}/popular/retiro.json`,
    expected: {
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
      transaction: {
        movementClass: 'ATM_WITHDRAWAL',
        direction: 'DEBIT',
        amount: 100,
        currency: 'DOP',
        transactionDate: '2026-10-12T00:00:00.000Z',
        merchant: 'BANCO POPULAR NACIONAL LO',
        last4: '5089',
      },
    },
  },
  {
    id: 'qik-ach-deposit',
    bank: 'QIK',
    fixture: `${EVALUATION_FIXTURES}/qik/deposito-recibido.json`,
    expected: {
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
      transaction: {
        movementClass: 'TRANSFER_IN',
        direction: 'TRANSFER',
        amount: 100,
        transactionDate: '2026-09-28T00:00:00.000Z',
        merchant: 'BANCO BHD LEON',
        accountNumberLast4: '3695',
      },
    },
  },
  {
    id: 'qik-toke-received',
    bank: 'QIK',
    fixture: `${EVALUATION_FIXTURES}/qik/toke-recibido.json`,
    expected: {
      relevance: true,
      semanticType: 'FIN_TRANSACTION',
      routes: ['FINANCE'],
      transaction: {
        movementClass: 'TRANSFER_IN',
        direction: 'TRANSFER',
        amount: 100,
        currency: 'DOP',
        transactionDate: '2026-09-28T00:00:00.000Z',
        merchant: 'REMITENTE DE PRUEBA',
        accountNumberLast4: '2581',
      },
    },
  },
];
