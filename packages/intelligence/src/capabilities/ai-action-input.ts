import type { AiActionInput, JsonObject } from '@personal-os/contracts';
import { z } from 'zod';

/**
 * El esquema zod del dominio da el JSON que ve el modelo y la validación de la
 * entrada de la acción: no se escribe un segundo esquema a mano.
 */
export function intelligenceActionInput(schema: z.ZodType): AiActionInput {
  const jsonSchema = z.toJSONSchema(schema, {
    unrepresentable: 'any',
  }) as JsonObject;
  // Los proveedores del modelo ya reciben el esquema sin la marca del dialecto.
  delete jsonSchema.$schema;

  return {
    jsonSchema,
    parse: (value: unknown) => schema.parse(value) as JsonObject,
  };
}
