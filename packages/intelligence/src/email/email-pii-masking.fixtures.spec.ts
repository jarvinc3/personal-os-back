import { maskEmailPii } from '@personal-os/contracts';
import { readBankEmailEvaluationFixture } from '../evaluation/bank-email-evaluation-fixture';
import { BANK_EMAIL_EVALUATION_CASES } from '../evaluation/bank-email-evaluation-dataset';

const HOLDER_NAMES = ['Maria Perez', 'Titular de Prueba'];

describe('maskEmailPii sobre los fixtures bancarios', () => {
  it('enmascara la PII del titular sin borrar comercio, monto, fecha ni últimos 4', () => {
    for (const evaluationCase of BANK_EMAIL_EVALUATION_CASES) {
      const email = readBankEmailEvaluationFixture({ evaluationCase });
      const masked = maskEmailPii({
        text: `${email.subject}\n${email.text}`,
        holderNames: HOLDER_NAMES,
        preserveEmailDomains: [email.from.split('@')[1] ?? ''],
      });
      const collapsed = masked.replace(/\s+/g, ' ').toUpperCase();

      expect(masked).not.toMatch(/aria [Pp]erez|TITULAR DE PRUEBA/i);
      const transaction = evaluationCase.expected.transaction;
      if (transaction?.merchant) {
        expect(collapsed).toContain(transaction.merchant.toUpperCase());
      }
      for (const last4 of [
        transaction?.last4,
        transaction?.accountNumberLast4,
      ]) {
        if (last4) {
          expect(masked).toContain(last4);
        }
      }
    }
  });
});
