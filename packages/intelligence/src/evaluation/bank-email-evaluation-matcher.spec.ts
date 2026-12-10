import type { EmailClassification } from '../email/email-classification.util';
import type { BankEmailExpected } from './bank-email-evaluation-case';
import { compareBankEmailClassification } from './bank-email-evaluation-matcher';

const expected: BankEmailExpected = {
  relevance: true,
  semanticType: 'FIN_TRANSACTION',
  routes: ['FINANCE'],
  transaction: {
    movementClass: 'PURCHASE',
    direction: 'DEBIT',
    amount: 100,
    currency: 'DOP',
    transactionDate: '2026-10-12T16:21:00.000Z',
    merchant: 'COMERCIO DE PRUEBA',
    last4: '6506',
  },
};

const actual: EmailClassification = {
  relevance: true,
  semanticType: 'FIN_TRANSACTION',
  routes: ['FINANCE'],
  confidence: 0.9,
  transaction: {
    movementClass: 'PURCHASE',
    direction: 'DEBIT',
    amount: 100,
    currency: 'DOP',
    transactionDate: '2026-10-12T16:21:00.000Z',
    merchant: 'Comercio de Prueba',
    last4: '6506',
  },
};

describe('compareBankEmailClassification', () => {
  it('matches the label and every extracted field', () => {
    const comparison = compareBankEmailClassification({ expected, actual });

    expect(comparison.classificationMatch).toBe(true);
    expect(comparison.fieldResults.every((field) => field.match)).toBe(true);
  });

  it('compares routes as a set and dates as instants', () => {
    const comparison = compareBankEmailClassification({
      expected,
      actual: {
        ...actual,
        routes: ['FINANCE'],
        transaction: {
          ...(actual.transaction ?? {}),
          transactionDate: '2026-10-12T12:21:00-04:00',
        },
      },
    });

    expect(comparison.classificationMatch).toBe(true);
    expect(
      comparison.fieldResults.find((field) => field.field === 'transactionDate')
        ?.match,
    ).toBe(true);
  });

  it('reports the field, the expected value and the obtained value', () => {
    const comparison = compareBankEmailClassification({
      expected,
      actual: {
        ...actual,
        transaction: {
          ...(actual.transaction ?? {}),
          amount: 99.99,
          merchant: 'OTRO',
        },
      },
    });

    expect(comparison.classificationMatch).toBe(true);
    expect(comparison.fieldResults).toEqual(
      expect.arrayContaining([
        {
          field: 'amount',
          expected: 100,
          actual: 99.99,
          match: false,
        },
        {
          field: 'merchant',
          expected: 'COMERCIO DE PRUEBA',
          actual: 'OTRO',
          match: false,
        },
      ]),
    );
  });

  it('fails when the expected transaction is missing', () => {
    const comparison = compareBankEmailClassification({
      expected,
      actual: { ...actual, transaction: undefined },
    });

    expect(comparison.classificationMatch).toBe(true);
    expect(
      comparison.fieldResults.find((field) => field.field === 'transaction'),
    ).toMatchObject({ expected: 'present', actual: 'none', match: false });
    expect(
      comparison.fieldResults.find((field) => field.field === 'amount'),
    ).toMatchObject({ expected: 100, actual: null, match: false });
  });

  it('fails when a notice invents a transaction', () => {
    const notice: BankEmailExpected = {
      relevance: true,
      semanticType: 'FIN_STATEMENT_NOTICE',
      routes: ['FINANCE'],
    };
    const comparison = compareBankEmailClassification({
      expected: notice,
      actual: { ...actual, semanticType: 'FIN_STATEMENT_NOTICE' },
    });

    expect(comparison.classificationMatch).toBe(true);
    expect(
      comparison.fieldResults.find((field) => field.field === 'transaction'),
    ).toMatchObject({ expected: 'none', actual: 'present', match: false });
  });

  it('fails when the semantic type or routes differ', () => {
    const comparison = compareBankEmailClassification({
      expected,
      actual: { ...actual, semanticType: 'PURCHASE_RECEIPT', routes: [] },
    });

    expect(comparison.classificationMatch).toBe(false);
  });
});
