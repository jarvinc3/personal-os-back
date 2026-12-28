import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateAccountDto } from './create-account.dto';
import { UpdateAccountDto } from './update-account.dto';

async function validationErrors(
  dtoClass: typeof CreateAccountDto | typeof UpdateAccountDto,
  body: Record<string, unknown>,
): Promise<number> {
  const dto = plainToInstance(dtoClass, body);
  return (await validate(dto)).length;
}

describe('account number DTO validation', () => {
  it('accepts an INVESTMENT account without a number', async () => {
    await expect(
      validationErrors(CreateAccountDto, {
        name: 'Fondo Alcanza',
        type: 'INVESTMENT',
        institutionId: '11111111-1111-4111-8111-111111111111',
      }),
    ).resolves.toBe(0);
  });

  it('accepts clearing the number on update with null values', async () => {
    await expect(
      validationErrors(UpdateAccountDto, {
        accountNumber: null,
        accountNumberLast4: null,
      }),
    ).resolves.toBe(0);
    await expect(
      validationErrors(UpdateAccountDto, { accountNumberLast4: null }),
    ).resolves.toBe(0);
  });

  it('rejects an account number outside the 4 to 34 digit rule', async () => {
    for (const accountNumber of ['123', '1'.repeat(35), 'abcd']) {
      await expect(
        validationErrors(CreateAccountDto, {
          name: 'Fondo Alcanza',
          type: 'INVESTMENT',
          institutionId: '11111111-1111-4111-8111-111111111111',
          accountNumber,
        }),
      ).resolves.toBeGreaterThan(0);
    }
  });

  it('rejects an invalid suffix and a suffix that does not match the full number', async () => {
    await expect(
      validationErrors(CreateAccountDto, {
        name: 'Fondo Alcanza',
        type: 'INVESTMENT',
        institutionId: '11111111-1111-4111-8111-111111111111',
        accountNumberLast4: '12',
      }),
    ).resolves.toBeGreaterThan(0);
    await expect(
      validationErrors(CreateAccountDto, {
        name: 'Fondo Alcanza',
        type: 'INVESTMENT',
        institutionId: '11111111-1111-4111-8111-111111111111',
        accountNumber: '001122335678',
        accountNumberLast4: '9999',
      }),
    ).resolves.toBeGreaterThan(0);
  });

  it('keeps CASH accounts free of account numbers', async () => {
    await expect(
      validationErrors(CreateAccountDto, {
        name: 'Efectivo',
        type: 'CASH',
        accountNumberLast4: '5678',
      }),
    ).resolves.toBeGreaterThan(0);
  });
});
