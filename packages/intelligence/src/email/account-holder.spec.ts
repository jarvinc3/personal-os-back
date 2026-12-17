import { HOLDER_PLACEHOLDER } from '@personal-os/contracts';
import {
  isAccountHolderName,
  withoutAccountHolderMerchant,
} from './account-holder';
import type { EmailClassification } from './email-classification.util';

const TRANSFER_IN: EmailClassification = {
  relevance: true,
  semanticType: 'FIN_TRANSACTION',
  routes: ['FINANCE'],
  confidence: 0.9,
  transaction: {
    kind: 'TRANSACTION',
    amount: 500,
    currency: 'DOP',
    direction: 'TRANSFER',
    movementClass: 'TRANSFER_IN',
    accountNumberLast4: '1111',
    merchant: HOLDER_PLACEHOLDER,
  },
};

describe('account-holder', () => {
  it('reconoce el placeholder del titular enmascarado', () => {
    expect(isAccountHolderName(HOLDER_PLACEHOLDER, ['Maria Perez'])).toBe(true);
    expect(
      isAccountHolderName(`Sr. ${HOLDER_PLACEHOLDER}`, ['Maria Perez']),
    ).toBe(true);
    expect(isAccountHolderName(HOLDER_PLACEHOLDER, [])).toBe(true);
  });

  it('quita un comercio que el modelo devuelve como placeholder del titular', () => {
    const cleaned = withoutAccountHolderMerchant({
      classification: TRANSFER_IN,
      holderNames: ['Maria Perez'],
    });

    expect(cleaned.transaction?.merchant).toBeUndefined();
    expect(cleaned.transaction).toMatchObject({
      movementClass: 'TRANSFER_IN',
      accountNumberLast4: '1111',
    });
  });

  it('conserva una contraparte con otro nombre', () => {
    const cleaned = withoutAccountHolderMerchant({
      classification: {
        ...TRANSFER_IN,
        transaction: {
          ...TRANSFER_IN.transaction!,
          merchant: 'Luis Miguel Santos',
        },
      },
      holderNames: ['Maria Perez'],
    });

    expect(cleaned.transaction?.merchant).toBe('Luis Miguel Santos');
  });
});
