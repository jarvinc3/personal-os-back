/** Precio por millón de tokens de un modelo: entrada y salida por separado. */
export type ModelPriceUsdPerMillionTokens = {
  input: number;
  output: number;
};

/**
 * Precio por millón de tokens de los modelos que usa el gateway. Groq y
 * OpenRouter publican la tabla por modelo; estos valores son la referencia
 * conservadora para el piloto y quedan pendientes de medir en DEV.
 *
 * Un modelo configurado que no esté aquí no tiene precio conocido: el costo se
 * registra vacío y se avisa en el log, en vez de inventar una tarifa. Agregarlo
 * es sumar su fila con los valores publicados por el proveedor.
 */
export const MODEL_PRICES_USD_PER_MILLION_TOKENS: Record<
  string,
  ModelPriceUsdPerMillionTokens
> = {
  // Groq: modelo Qwen de la familia 27B.
  'qwen/qwen3.8-27b': { input: 0.2, output: 0.6 },
  // OpenRouter: DeepSeek Flash.
  'deepseek/deepseek-v4-flash': { input: 0.14, output: 0.28 },
};

/** Tarifa del modelo, o null si no hay precio publicado en la tabla. */
export function modelPriceUsdPerMillionTokens(
  model: string,
): ModelPriceUsdPerMillionTokens | null {
  return MODEL_PRICES_USD_PER_MILLION_TOKENS[model] ?? null;
}

/**
 * Precio más alto de la tabla por millón de tokens. Es el techo con el que se
 * reserva el costo de una llamada antes de conocer su modelo real; no es una
 * tarifa para cobrar.
 */
export function highestKnownModelPriceUsd(): ModelPriceUsdPerMillionTokens {
  return Object.values(MODEL_PRICES_USD_PER_MILLION_TOKENS).reduce(
    (highest, price) => ({
      input: Math.max(highest.input, price.input),
      output: Math.max(highest.output, price.output),
    }),
    { input: 0, output: 0 },
  );
}

/**
 * Costo en USD del uso informado, o null cuando el modelo no tiene tarifa
 * conocida. Sin tarifa no se inventa un costo; el llamador lo registra vacío y
 * avisa con `unknownModelPriceMessage`.
 */
export function inferenceCostUsd({
  model,
  inputTokens,
  outputTokens,
}: {
  model: string;
  inputTokens?: number | null;
  outputTokens?: number | null;
}): number | null {
  const price = modelPriceUsdPerMillionTokens(model);
  if (!price) {
    return null;
  }
  const input = Math.max(0, inputTokens ?? 0);
  const output = Math.max(0, outputTokens ?? 0);
  return (
    (input / 1_000_000) * price.input + (output / 1_000_000) * price.output
  );
}

/** Línea de log para un modelo sin tarifa; no incluye datos del usuario. */
export function unknownModelPriceMessage(model: string): string {
  return `AI model ${model} has no price in MODEL_PRICES_USD_PER_MILLION_TOKENS: cost left empty`;
}

const warnedUnknownModels = new Set<string>();

/**
 * Marca el modelo como avisado y devuelve true la primera vez que este proceso
 * lo ve sin tarifa, para avisar una vez por modelo y no en cada inferencia.
 */
export function markUnknownModelPriceWarned(model: string): boolean {
  if (warnedUnknownModels.has(model)) {
    return false;
  }
  warnedUnknownModels.add(model);
  return true;
}
