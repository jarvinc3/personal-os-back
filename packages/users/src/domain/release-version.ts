export const RELEASE_VERSION_MAX_LENGTH = 32;
export const RELEASE_VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

/** La versión de Novedades que guarda el perfil: X.Y.Z, sin prefijo. */
export function isReleaseVersionValue(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= RELEASE_VERSION_MAX_LENGTH &&
    RELEASE_VERSION_PATTERN.test(value)
  );
}
