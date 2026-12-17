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
    ).toEqual(['APAP', 'BHD', 'POPULAR', 'QIK', 'SANTA_CRUZ']);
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

  it('uses the flat email shape and stripped forwarding headers', () => {
    for (const evaluationCase of BANK_EMAIL_EVALUATION_CASES) {
      if (
        !evaluationCase.fixture.startsWith(
          'packages/intelligence/test/fixtures/bank-email-evaluation/',
        )
      ) {
        continue;
      }
      const raw = JSON.parse(
        readFileSync(resolve(process.cwd(), evaluationCase.fixture), 'utf8'),
      ) as Record<string, unknown>;
      expect(Object.keys(raw).sort()).toEqual([
        'date',
        'from',
        'subject',
        'text',
      ]);
      const email = readBankEmailEvaluationFixture({ evaluationCase });
      expect(email.text).not.toMatch(/Mensaje reenviado|Forwarded message/i);
    }
  });

  it('keeps every expected merchant trimmed, collapsed and uppercase', () => {
    for (const evaluationCase of BANK_EMAIL_EVALUATION_CASES) {
      const merchant = evaluationCase.expected.transaction?.merchant;
      if (merchant === undefined) {
        continue;
      }
      expect(merchant).toBe(merchant.trim().replace(/\s+/g, ' ').toUpperCase());
      expect(merchant).not.toBe('MARIA PEREZ');
      expect(merchant).not.toBe('TITULAR DE PRUEBA');
    }
  });

  it('excludes the holder from the expected merchant on BHD transfers', () => {
    const transferIds = [
      'bhd-transfer-between-own-products',
      'bhd-transfer-other-banks',
      'bhd-transfer-other-banks-beneficiary-copy',
    ];
    for (const id of transferIds) {
      const evaluationCase = BANK_EMAIL_EVALUATION_CASES.find(
        (item) => item.id === id,
      );
      if (!evaluationCase) {
        throw new Error(`Missing evaluation case: ${id}`);
      }
      const email = readBankEmailEvaluationFixture({ evaluationCase });
      expect(email.text).toContain('MARIA PEREZ');
      expect(evaluationCase.expected.transaction?.merchant).toBeUndefined();
    }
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
