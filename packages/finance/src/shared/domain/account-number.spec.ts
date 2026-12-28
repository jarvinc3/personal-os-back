import { isAccountNumberRequired } from './account-number';

describe('isAccountNumberRequired', () => {
  it('does not require a number for INVESTMENT accounts in any institution', () => {
    for (const institutionType of [
      'bank',
      'credit_union',
      'digital_wallet',
      'broker',
      'other',
    ]) {
      expect(
        isAccountNumberRequired({
          accountType: 'INVESTMENT',
          institutionType,
        }),
      ).toBe(false);
    }
  });

  it('does not require a number for accounts in digital wallets', () => {
    expect(
      isAccountNumberRequired({
        accountType: 'CHECKING',
        institutionType: 'digital_wallet',
      }),
    ).toBe(false);
    expect(
      isAccountNumberRequired({
        accountType: 'SAVINGS',
        institutionType: 'digital_wallet',
      }),
    ).toBe(false);
  });

  it('requires a number for CHECKING and SAVINGS at banks and credit unions', () => {
    for (const accountType of ['CHECKING', 'SAVINGS']) {
      expect(
        isAccountNumberRequired({ accountType, institutionType: 'bank' }),
      ).toBe(true);
      expect(
        isAccountNumberRequired({
          accountType,
          institutionType: 'credit_union',
        }),
      ).toBe(true);
    }
  });

  it('does not apply to CASH accounts, which never carry a number', () => {
    expect(
      isAccountNumberRequired({
        accountType: 'CASH',
        institutionType: 'cash',
      }),
    ).toBe(false);
  });
});
