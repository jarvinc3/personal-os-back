import { merchantListConditions } from './merchant-queries';

describe('merchantListConditions', () => {
  it('filters by kind when the query asks for one', () => {
    expect(
      merchantListConditions({ cursor: null, take: 21, kind: 'ORIGIN' }),
    ).toEqual(expect.arrayContaining([{ kind: 'ORIGIN' }]));
  });

  it('returns both kinds when no kind is given', () => {
    const conditions = merchantListConditions({ cursor: null, take: 21 });

    expect(conditions).toEqual([]);
  });
});
