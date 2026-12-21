import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListTransactionsQueryDto } from './list-transactions-query.dto';

async function validateQuery(raw: Record<string, unknown>) {
  return validate(plainToInstance(ListTransactionsQueryDto, raw));
}

describe('ListTransactionsQueryDto amount range', () => {
  it('accepts a valid numeric range', async () => {
    const errors = await validateQuery({
      limit: 20,
      amountMin: '10.50',
      amountMax: '20',
    });

    expect(errors).toEqual([]);
  });

  it('accepts only amountMin or only amountMax', async () => {
    await expect(validateQuery({ amountMin: '10' })).resolves.toEqual([]);
    await expect(validateQuery({ amountMax: '20' })).resolves.toEqual([]);
  });

  it('rejects a negative amount', async () => {
    const errors = await validateQuery({ amountMin: '-1' });

    expect(errors).toHaveLength(1);
    expect(errors[0]?.property).toBe('amountMin');
  });

  it('rejects a non numeric amount', async () => {
    const errors = await validateQuery({ amountMax: 'mucho' });

    expect(errors).toHaveLength(1);
    expect(errors[0]?.property).toBe('amountMax');
  });

  it('rejects a range where amountMin is greater than amountMax', async () => {
    const errors = await validateQuery({ amountMin: '50', amountMax: '10' });

    expect(errors).toHaveLength(1);
    expect(errors[0]?.constraints).toMatchObject({
      amountRange: 'amountMin no puede ser mayor que amountMax',
    });
  });
});
