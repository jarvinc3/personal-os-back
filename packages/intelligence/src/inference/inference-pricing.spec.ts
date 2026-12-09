import {
  inferenceCostUsd,
  highestKnownModelPriceUsd,
  markUnknownModelPriceWarned,
  modelPriceUsdPerMillionTokens,
} from './inference-pricing';

describe('inferenceCostUsd', () => {
  it('usa la tarifa del modelo cuando está en la tabla', () => {
    expect(
      inferenceCostUsd({
        model: 'deepseek/deepseek-v4-flash',
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
      }),
    ).toBeCloseTo(0.14 + 0.28, 6);
  });

  it('deja el costo vacío cuando el modelo no tiene tarifa publicada', () => {
    expect(
      inferenceCostUsd({
        model: 'modelo-sin-tarifa',
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
      }),
    ).toBeNull();
  });

  it('no inventa consumo cuando el proveedor no devuelve tokens', () => {
    expect(inferenceCostUsd({ model: 'deepseek/deepseek-v4-flash' })).toBe(0);
  });

  it('publica el precio de cada modelo configurado por defecto', () => {
    expect(modelPriceUsdPerMillionTokens('qwen/qwen3.8-27b')).toEqual({
      input: 0.2,
      output: 0.6,
    });
    expect(modelPriceUsdPerMillionTokens('modelo-sin-tarifa')).toBeNull();
  });

  it('usa el precio más alto de la tabla como techo de la reserva', () => {
    expect(highestKnownModelPriceUsd()).toEqual({ input: 0.2, output: 0.6 });
  });

  it('marca una sola vez cada modelo sin tarifa', () => {
    // Modelos propios para no depender del orden de otras pruebas.
    expect(markUnknownModelPriceWarned('proveedor/primero')).toBe(true);
    expect(markUnknownModelPriceWarned('proveedor/primero')).toBe(false);
    expect(markUnknownModelPriceWarned('proveedor/segundo')).toBe(true);
  });
});
