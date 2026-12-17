import {
  MIN_MERCHANT_ENRICHMENT_CONFIDENCE,
  resolveMerchantEnrichmentSuggestion,
  type ExistingMerchantOption,
  type VisibleCategory,
} from './merchant-enrichment';

const categories: VisibleCategory[] = [
  { id: 'cat-food', name: 'Alimentación', type: 'EXPENSE' },
  { id: 'cat-transport', name: 'Transporte', type: 'EXPENSE' },
  { id: 'cat-salary', name: 'Salario', type: 'INCOME' },
];

const merchants: ExistingMerchantOption[] = [
  { id: 'merchant-uber', name: 'Uber' },
];

describe('resolveMerchantEnrichmentSuggestion', () => {
  it('acepta nombre limpio, categoría visible del tipo correcto y alias existente', () => {
    expect(
      resolveMerchantEnrichmentSuggestion({
        output: {
          name: '  Supermercados   Nacional ',
          categoryName: 'alimentacion',
          aliasOfMerchantId: null,
          confidence: 0.9,
        },
        categories,
        existingMerchants: merchants,
        transactionType: 'DEBIT',
      }),
    ).toEqual({
      name: 'Supermercados Nacional',
      categoryId: 'cat-food',
      aliasOfMerchantId: null,
    });
  });

  it('descarta una categoría inventada o de otro tipo', () => {
    expect(
      resolveMerchantEnrichmentSuggestion({
        output: {
          name: 'Uber',
          categoryName: 'Categoría inventada',
          confidence: 0.9,
        },
        categories,
        existingMerchants: merchants,
        transactionType: 'DEBIT',
      })?.categoryId,
    ).toBeNull();
    expect(
      resolveMerchantEnrichmentSuggestion({
        output: {
          name: 'Uber',
          categoryName: 'Salario',
          confidence: 0.9,
        },
        categories,
        existingMerchants: merchants,
        transactionType: 'DEBIT',
      })?.categoryId,
    ).toBeNull();
  });

  it('descarta el alias si el id no está entre los comercios del usuario', () => {
    const suggestion = resolveMerchantEnrichmentSuggestion({
      output: {
        name: 'Uber',
        categoryName: 'Transporte',
        aliasOfMerchantId: 'merchant-ajeno',
        confidence: 0.9,
      },
      categories,
      existingMerchants: merchants,
      transactionType: 'DEBIT',
    });
    expect(suggestion).toEqual({
      name: 'Uber',
      categoryId: 'cat-transport',
      aliasOfMerchantId: null,
    });
  });

  it('no aplica ninguna sugerencia por debajo del umbral de confianza', () => {
    expect(
      resolveMerchantEnrichmentSuggestion({
        output: {
          name: 'Uber',
          categoryName: 'Transporte',
          aliasOfMerchantId: 'merchant-uber',
          confidence: MIN_MERCHANT_ENRICHMENT_CONFIDENCE - 0.01,
        },
        categories,
        existingMerchants: merchants,
        transactionType: 'DEBIT',
      }),
    ).toBeNull();
  });

  it('devuelve null cuando el modelo no aporta nada utilizable', () => {
    expect(
      resolveMerchantEnrichmentSuggestion({
        output: { name: '   ', categoryName: null, confidence: 0.9 },
        categories,
        existingMerchants: merchants,
        transactionType: 'DEBIT',
      }),
    ).toBeNull();
  });
});
