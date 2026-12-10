import {
  compareUnusualExpense,
  UNUSUAL_EXPENSE_MIN_HISTORY,
} from './unusual-expense';

describe('compareUnusualExpense', () => {
  it('no compara una categoría con menos de cinco gastos previos', () => {
    const history = [100, 100, 100, 100];

    expect(history.length).toBe(UNUSUAL_EXPENSE_MIN_HISTORY - 1);
    expect(compareUnusualExpense({ amount: 10_000, history })).toBeNull();
  });

  it('marca el gasto que supera tres veces la mediana y el percentil 90', () => {
    const comparison = compareUnusualExpense({
      amount: 400,
      history: [100, 100, 100, 100, 100],
    });

    expect(comparison).toEqual({
      median: 100,
      percentile: 100,
      timesMedian: 4,
    });
  });

  it('no marca el gasto que supera la mediana pero no el percentil 90', () => {
    expect(
      compareUnusualExpense({
        amount: 400,
        history: [100, 100, 100, 100, 1_000],
      }),
    ).toBeNull();
  });

  it('no marca el gasto que supera el percentil 90 pero no el triple de la mediana', () => {
    expect(
      compareUnusualExpense({
        amount: 350,
        history: [100, 100, 100, 100, 400],
      }),
    ).toBeNull();
  });

  it('usa la media de los dos valores centrales cuando el historial es par', () => {
    const comparison = compareUnusualExpense({
      amount: 1_200,
      history: [100, 200, 300, 400, 500, 600],
    });

    expect(comparison?.median).toBe(350);
    expect(comparison?.percentile).toBe(600);
    expect(comparison?.timesMedian).toBeCloseTo(3.43, 2);
  });

  it('no compara cuando la mediana es cero', () => {
    expect(
      compareUnusualExpense({
        amount: 10,
        history: [0, 0, 0, 0, 0],
      }),
    ).toBeNull();
  });
});
