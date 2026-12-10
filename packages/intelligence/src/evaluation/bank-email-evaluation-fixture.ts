import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
  BankEmailEvaluationCase,
  BankEmailFixture,
  BankEmailFixtureEmail,
} from './bank-email-evaluation-case';

/**
 * Lee el correo de un caso. `fixture` es relativo a la raíz del repo; un
 * archivo con arreglo `emails` usa `emailIndex`.
 */
export function readBankEmailEvaluationFixture({
  evaluationCase,
  root = process.cwd(),
}: {
  evaluationCase: BankEmailEvaluationCase;
  root?: string;
}): BankEmailFixtureEmail {
  const fixturePath = resolve(root, evaluationCase.fixture);
  const fixture = JSON.parse(
    readFileSync(fixturePath, 'utf8'),
  ) as BankEmailFixture;
  if (evaluationCase.emailIndex === undefined) {
    return fixture;
  }
  const email = fixture.emails?.[evaluationCase.emailIndex];
  if (!email) {
    throw new Error(
      `El fixture ${evaluationCase.fixture} no tiene el correo ${evaluationCase.emailIndex}`,
    );
  }
  return email;
}
