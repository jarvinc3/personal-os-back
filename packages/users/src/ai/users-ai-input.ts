import type { AiActionInput, JsonObject } from '@personal-os/contracts';
import { z } from 'zod';
import {
  WEEK_STARTS_ON_VALUES,
  type WeekStartsOn,
} from '../domain/defaults/global-preferences-defaults';

/**
 * El esquema zod da el JSON que ve el modelo y la validación de la entrada; no
 * se escribe un segundo esquema a mano. Igual que en Finanzas.
 */
export function usersActionInput(schema: z.ZodType): AiActionInput {
  const jsonSchema = z.toJSONSchema(schema, {
    unrepresentable: 'any',
  }) as JsonObject;
  delete jsonSchema.$schema;

  return {
    jsonSchema,
    parse: (value: unknown) => schema.parse(value) as JsonObject,
  };
}

/** Un `AAAA-MM` no aplica aquí: las preferencias son valores sueltos. */
export function isWeekStartsOnValue(value: unknown): value is WeekStartsOn {
  return WEEK_STARTS_ON_VALUES.includes(value as WeekStartsOn);
}
