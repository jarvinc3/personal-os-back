import {
  aiInvocationContextKey,
  aiInvocationContextView,
  readInvocationContext,
} from './ai-invocation-context-key';

describe('aiInvocationContextKey', () => {
  it('ignora el orden de claves de objetos, pero mantiene las diferencias de vista', () => {
    const first = aiInvocationContextKey({
      route: '/finance',
      view: 'planning',
    });
    const reordered = aiInvocationContextKey({
      view: 'planning',
      route: '/finance',
    });
    const otherRoute = aiInvocationContextKey({
      route: '/finance/accounts',
      view: 'planning',
    });
    expect(first).toBe(reordered);
    expect(first).not.toBe(otherRoute);
  });

  it('no cambia la clave cuando cambian los filtros', () => {
    const withoutFilters = aiInvocationContextKey({
      route: '/finance/planning',
    });
    const november = aiInvocationContextKey({
      route: '/finance/planning',
      filters: { month: '2026-11' },
    });
    const searched = aiInvocationContextKey({
      route: '/finance/planning',
      filters: { q: 'café', order: 'DESC' },
    });

    expect(november).toBe(withoutFilters);
    expect(searched).toBe(withoutFilters);
  });

  it('separa vista, hoja y entidad', () => {
    const view = aiInvocationContextKey({
      route: '/finance/planning',
      view: 'budgets',
    });
    const sheet = aiInvocationContextKey({
      route: '/finance/planning',
      sheet: 'budget-sheet',
    });
    const entity = aiInvocationContextKey({
      route: '/finance/planning',
      entityRef: { type: 'budget', id: 'b-1' },
    });

    expect(new Set([view, sheet, entity]).size).toBe(3);
  });

  it('trata la entidad en minúsculas como la misma vista', () => {
    expect(
      aiInvocationContextKey({
        route: '/finance/planning',
        entityRef: { type: 'budget', id: 'ABCDEF' },
      }),
    ).toBe(
      aiInvocationContextKey({
        route: '/finance/planning',
        entityRef: { type: 'budget', id: 'abcdef' },
      }),
    );
  });

  it('fija la clave que documenta budget-chat.md para la web', () => {
    // La web calcula el mismo SHA-256 para pedir /conversations/latest.
    expect(
      aiInvocationContextKey({
        route: '/finance/planning',
        view: 'planning',
      }),
    ).toBe('9d832c85c2825db725c3fdc4e57acae1f8566cfec554b69adffbc30d230f4d71');
    expect(
      aiInvocationContextKey({
        route: '/finance/planning',
        view: 'planning',
        entityRef: {
          type: 'budget',
          id: '0f5a1b0c-3c9c-4c58-b0e6-9c4b1e2a7d10',
        },
      }),
    ).toBe('139106c6490bc4badd3e0d106ea12f1ead754e35a4cc2d3f73a9647de708b8ed');
  });

  it('ordena claves sin depender del locale del runtime', () => {
    const localeCompare = jest
      .spyOn(String.prototype, 'localeCompare')
      .mockImplementation(() => {
        throw new Error('No debe consultar el locale del runtime');
      });
    try {
      expect(
        aiInvocationContextKey({
          route: '/finance',
          entityRef: { type: 'category', id: 'ä' },
        }),
      ).toBe(
        aiInvocationContextKey({
          entityRef: { type: 'category', id: 'ä' },
          route: '/finance',
        }),
      );
      expect(localeCompare).not.toHaveBeenCalled();
    } finally {
      localeCompare.mockRestore();
    }
  });
});

describe('aiInvocationContextView', () => {
  it('deja solo ruta, vista o hoja y entidad', () => {
    expect(
      aiInvocationContextView({
        route: '/finance/planning',
        view: 'budgets',
        filters: { month: '2026-11' },
        entityRef: { type: 'budget', id: 'B-1' },
      }),
    ).toEqual({
      route: '/finance/planning',
      view: 'budgets',
      entityRef: { type: 'budget', id: 'b-1' },
    });
  });
});

describe('readInvocationContext', () => {
  it('lee un contexto guardado y descarta las claves desconocidas', () => {
    expect(
      readInvocationContext({
        route: '/finance/planning',
        sheet: 'budget-sheet',
        filters: { month: '2026-11' },
        extra: true,
      }),
    ).toEqual({ route: '/finance/planning', sheet: 'budget-sheet' });
  });

  it('devuelve null cuando no hay ruta', () => {
    expect(readInvocationContext({ view: 'planning' })).toBeNull();
    expect(readInvocationContext(null)).toBeNull();
    expect(readInvocationContext('texto')).toBeNull();
  });
});
