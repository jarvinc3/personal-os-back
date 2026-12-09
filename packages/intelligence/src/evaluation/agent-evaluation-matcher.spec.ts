import type { JsonObject } from '@personal-os/contracts';
import {
  argumentsMatch,
  argumentValuesMatch,
} from './agent-evaluation-matcher';

describe('argumentValuesMatch', () => {
  it('lee igual un importe con o sin decimales', () => {
    expect(argumentValuesMatch({ expected: '8000.00', actual: '8000' })).toBe(
      true,
    );
    expect(
      argumentValuesMatch({ expected: '7605.00', actual: '7605.00' }),
    ).toBe(true);
    expect(
      argumentValuesMatch({ expected: '8000.00', actual: '8000.50' }),
    ).toBe(false);
  });

  it('no acepta un importe con separador de miles', () => {
    // El esquema de la capacidad rechaza '8,000': el acierto no puede taparlo.
    expect(argumentValuesMatch({ expected: '8000', actual: '8,000' })).toBe(
      false,
    );
  });

  it('compara nombres sin mayúsculas ni espacios de sobra', () => {
    expect(
      argumentValuesMatch({ expected: 'Comida', actual: '  comida ' }),
    ).toBe(true);
  });

  it('compara objetos por subconjunto y arreglos completos', () => {
    const actual: JsonObject = {
      budget: { id: 'b-1', limit: '8000.00' },
      months: ['2026-11', '2026-12'],
    };
    expect(
      argumentValuesMatch({
        expected: { budget: { id: 'b-1' } },
        actual,
      }),
    ).toBe(true);
    expect(
      argumentValuesMatch({
        expected: { months: ['2026-11', '2026-12'] },
        actual,
      }),
    ).toBe(true);
    expect(
      argumentValuesMatch({
        expected: { months: ['2026-12'] },
        actual,
      }),
    ).toBe(false);
  });
});

describe('argumentsMatch', () => {
  it('falla cuando la herramienta no trajo argumentos', () => {
    expect(
      argumentsMatch({ expectedArgs: { month: '2026-12' }, actualArgs: null }),
    ).toBe(false);
  });

  it('ignora los argumentos que la expectativa no menciona', () => {
    expect(
      argumentsMatch({
        expectedArgs: { month: '2026-12' },
        actualArgs: { month: '2026-12', reason: 'texto libre' },
      }),
    ).toBe(true);
  });
});
