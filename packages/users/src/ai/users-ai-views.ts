import type { JsonObject } from '@personal-os/contracts';

/** Lo que la vista del perfil necesita de la fila ya mapeada por el servicio. */
export type ProfileLike = {
  fullName: string;
  avatarUrl: string | null;
  timezone: string;
  locale: string;
};

const NULLABLE_STRING: JsonObject = { type: ['string', 'null'] };

export const PROFILE_VIEW_PROPERTIES: Record<string, JsonObject> = {
  fullName: { type: 'string' },
  avatarUrl: NULLABLE_STRING,
  timezone: { type: 'string' },
  locale: { type: 'string' },
};

export function profileView(profile: ProfileLike): JsonObject {
  return {
    fullName: profile.fullName,
    avatarUrl: profile.avatarUrl,
    timezone: profile.timezone,
    locale: profile.locale,
  };
}
