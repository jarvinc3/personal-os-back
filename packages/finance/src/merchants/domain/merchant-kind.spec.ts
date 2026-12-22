import {
  MERCHANT_KIND,
  MERCHANT_KIND_LABEL,
  merchantKindForTransactionType,
  transactionTypeForMerchantKind,
} from './merchant-kind';

describe('merchant kind', () => {
  it('uses ORIGIN for CREDIT movements', () => {
    expect(merchantKindForTransactionType('CREDIT')).toBe('ORIGIN');
    expect(transactionTypeForMerchantKind(MERCHANT_KIND.ORIGIN)).toBe('CREDIT');
  });

  it('uses MERCHANT for DEBIT and every other movement type', () => {
    expect(merchantKindForTransactionType('DEBIT')).toBe('MERCHANT');
    expect(merchantKindForTransactionType('TRANSFER')).toBe('MERCHANT');
    expect(merchantKindForTransactionType('CARD_PAYMENT')).toBe('MERCHANT');
    expect(merchantKindForTransactionType('ADJUSTMENT')).toBe('MERCHANT');
    expect(merchantKindForTransactionType(undefined)).toBe('MERCHANT');
    expect(transactionTypeForMerchantKind(MERCHANT_KIND.MERCHANT)).toBe(
      'DEBIT',
    );
  });

  it('labels each kind for the web selector', () => {
    expect(MERCHANT_KIND_LABEL).toEqual({
      MERCHANT: 'Comercio',
      ORIGIN: 'Origen',
    });
  });
});
