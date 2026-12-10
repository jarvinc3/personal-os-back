import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { assertBankEmailEvaluationCases } from './bank-email-evaluation-case';
import { BANK_EMAIL_EVALUATION_CASES } from './bank-email-evaluation-dataset';
import { readBankEmailEvaluationFixture } from './bank-email-evaluation-fixture';

describe('bank email evaluation dataset', () => {
  it('is valid and has the three banks', () => {
    expect(() =>
      assertBankEmailEvaluationCases(BANK_EMAIL_EVALUATION_CASES),
    ).not.toThrow();
    expect(
      [...new Set(BANK_EMAIL_EVALUATION_CASES.map((item) => item.bank))].sort(),
    ).toEqual(['BHD', 'POPULAR', 'QIK']);
  });

  it('references fixtures that exist and have the selected email', () => {
    for (const evaluationCase of BANK_EMAIL_EVALUATION_CASES) {
      expect(existsSync(resolve(process.cwd(), evaluationCase.fixture))).toBe(
        true,
      );
      const email = readBankEmailEvaluationFixture({ evaluationCase });
      expect(email.from).toContain('@');
      expect(email.subject.length).toBeGreaterThan(0);
      expect(email.text.length).toBeGreaterThan(0);
      expect(Number.isNaN(new Date(email.date).getTime())).toBe(false);
    }
  });

  it('does not contain the owner name or a raw card number', () => {
    const texts = BANK_EMAIL_EVALUATION_CASES.map((evaluationCase) => {
      const email = readBankEmailEvaluationFixture({ evaluationCase });
      return `${email.from}\n${email.subject}\n${email.text}`;
    }).join('\n');

    expect(texts).not.toMatch(/Jarvin|JARVIN|PEREZ GOMEZ/i);
    expect(texts).not.toMatch(/\b\d{16}\b/);
    expect(texts).not.toMatch(/@(?:gmail|hotmail|outlook)\./i);
  });

  it('keeps every expected transaction inside a transaction type', () => {
    for (const evaluationCase of BANK_EMAIL_EVALUATION_CASES) {
      if (evaluationCase.expected.transaction) {
        expect([
          'FIN_TRANSACTION',
          'PURCHASE_RECEIPT',
          'SUBSCRIPTION_BILLING',
        ]).toContain(evaluationCase.expected.semanticType);
      }
    }
  });

  it('rejects a duplicate id', () => {
    const first = BANK_EMAIL_EVALUATION_CASES[0];
    expect(() => assertBankEmailEvaluationCases([first, { ...first }])).toThrow(
      /duplicate id/,
    );
  });

  it('keeps the fixture files readable after the dataset changes', () => {
    const fixture = readFileSync(
      resolve(process.cwd(), BANK_EMAIL_EVALUATION_CASES[0].fixture),
      'utf8',
    );
    expect(() => JSON.parse(fixture)).not.toThrow();
  });
});
