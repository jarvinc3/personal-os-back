import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateMerchantDto } from './create-merchant.dto';
import { ListMerchantsQueryDto } from './list-merchants-query.dto';

describe('CreateMerchantDto kind', () => {
  it('accepts MERCHANT and ORIGIN', async () => {
    const merchant = plainToInstance(CreateMerchantDto, {
      name: 'Supermercado Nacional',
      kind: 'MERCHANT',
    });
    const origin = plainToInstance(CreateMerchantDto, {
      name: 'Nómina',
      kind: 'ORIGIN',
    });

    await expect(validate(merchant)).resolves.toEqual([]);
    await expect(validate(origin)).resolves.toEqual([]);
  });

  it('rejects a kind outside the enum', async () => {
    const dto = plainToInstance(CreateMerchantDto, {
      name: 'Nómina',
      kind: 'INCOME',
    });

    const errors = await validate(dto);

    expect(errors).toHaveLength(1);
    expect(errors[0]?.property).toBe('kind');
  });
});

describe('ListMerchantsQueryDto kind', () => {
  it('accepts each valid kind', async () => {
    const query = plainToInstance(ListMerchantsQueryDto, {
      limit: 20,
      kind: 'ORIGIN',
    });

    await expect(validate(query)).resolves.toEqual([]);
  });

  it('rejects an invalid kind', async () => {
    const query = plainToInstance(ListMerchantsQueryDto, {
      limit: 20,
      kind: 'OTHER',
    });

    const errors = await validate(query);

    expect(errors).toHaveLength(1);
    expect(errors[0]?.property).toBe('kind');
  });
});
