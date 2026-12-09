import type {
  AiActionConfirmation,
  AiActionPolicy,
  AiActionReversibility,
  AiCapabilityDescriptor,
} from '@personal-os/contracts';

/**
 * Lo que la definición de la acción dice de sí misma y lo que el dueño de la
 * cuenta eligió en sus ajustes.
 */
export type ActionPolicyInput = {
  effect: AiCapabilityDescriptor['effect'];
  actionPolicy?: AiActionPolicy;
  reversibility?: AiActionReversibility;
  confirmation?: AiActionConfirmation;
  /** `ai.confirmBeforeActions`: con `false`, lo reversible se aplica solo. */
  confirmBeforeActions: boolean;
  /**
   * La acción nació de un correo. El correo siempre confirma: la preferencia
   * del dueño y el nivel declarado no pueden saltárselo (decisión del owner,
   * 8 dic 2026).
   */
  emailDerived?: boolean;
};

/**
 * Niveles de confirmación de una acción: una lectura nunca confirma; una
 * escritura de origen correo siempre confirma; una escritura reversible sigue
 * la preferencia del usuario; lo irreversible o lo que mueve saldo siempre
 * confirma. `FORBIDDEN` bloquea siempre, sin importar los ajustes, y una
 * escritura sin nivel declarado sigue fail-closed.
 */
export function resolveActionPolicy({
  effect,
  actionPolicy,
  confirmation,
  confirmBeforeActions,
  emailDerived = false,
}: ActionPolicyInput): AiActionPolicy {
  if (effect !== 'WRITE') {
    return 'AUTO_ALLOWED';
  }
  if (actionPolicy === 'FORBIDDEN') {
    return 'FORBIDDEN';
  }
  if (emailDerived) {
    return 'CONFIRM_REQUIRED';
  }
  if (confirmation === 'ALWAYS') {
    return 'CONFIRM_REQUIRED';
  }
  if (confirmation === 'USER_PREFERENCE') {
    return confirmBeforeActions ? 'CONFIRM_REQUIRED' : 'AUTO_ALLOWED';
  }
  return actionPolicy ?? 'FORBIDDEN';
}

/** Si la preferencia del usuario decide el nivel de esta escritura. */
export function followsUserPreference(
  capability: AiCapabilityDescriptor,
): boolean {
  return (
    capability.effect === 'WRITE' &&
    capability.confirmation === 'USER_PREFERENCE'
  );
}

/** Lo que decide si una política guardada sigue siendo válida. */
export type AllowedPolicyInput = {
  capability: Pick<
    AiCapabilityDescriptor,
    'effect' | 'actionPolicy' | 'confirmation'
  >;
  policy: AiActionPolicy;
  /** La acción nació de un correo: la confirmación fue escalada. */
  emailDerived?: boolean;
};

/**
 * Si una política sigue siendo válida para la definición actual: lo que exige
 * confirmación siempre solo admite `CONFIRM_REQUIRED`, lo reversible admite la
 * decisión del dueño y lo que no declara nivel conserva su política. `FORBIDDEN`
 * nunca ejecuta.
 */
export function isPolicyAllowedFor({
  capability,
  policy,
  emailDerived = false,
}: AllowedPolicyInput): boolean {
  if (capability.effect !== 'WRITE' || policy === 'FORBIDDEN') {
    return false;
  }
  if (capability.actionPolicy === 'FORBIDDEN') {
    return false;
  }
  // El correo escala a confirmación incluso si la definición no la declara:
  // es más estricta que la política guardada y el usuario ya la aprobó.
  if (emailDerived && policy === 'CONFIRM_REQUIRED') {
    return true;
  }
  if (capability.confirmation === 'ALWAYS') {
    return policy === 'CONFIRM_REQUIRED';
  }
  if (capability.confirmation === 'USER_PREFERENCE') {
    return policy === 'AUTO_ALLOWED' || policy === 'CONFIRM_REQUIRED';
  }
  return capability.actionPolicy === policy;
}
