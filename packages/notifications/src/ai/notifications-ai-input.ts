import type { JsonObject } from '@personal-os/contracts';
import { z } from 'zod';

export const NOTIFICATION_CHANNELS = ['IN_APP', 'PUSH', 'EMAIL'] as const;

/** El esquema zod da el JSON que ve el modelo y la validación de la entrada. */
export function notificationsActionInput(schema: z.ZodType): {
  jsonSchema: JsonObject;
  parse(value: unknown): JsonObject;
} {
  const jsonSchema = z.toJSONSchema(schema, {
    unrepresentable: 'any',
  }) as JsonObject;
  delete jsonSchema.$schema;

  return {
    jsonSchema,
    parse: (value: unknown) => schema.parse(value) as JsonObject,
  };
}
