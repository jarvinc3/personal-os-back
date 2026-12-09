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
};

/**
 * Niveles de confirmación de una acción: una lectura nunca confirma; una
 * escritura reversible sigue la preferencia del usuario; lo irreversible o lo
 * que mueve saldo siempre confirma. `FORBIDDEN` bloquea siempre, sin importar
 * los ajustes, y una escritura sin nivel declarado sigue fail-closed.
 */
export function resolveActionPolicy({
  effect,
  actionPolicy,
  confirmation,
  confirmBeforeActions,
}: ActionPolicyInput): AiActionPolicy {
  if (effect !== 'WRITE') {
    return 'AUTO_ALLOWED';
  }
  if (actionPolicy === 'FORBIDDEN') {
    return 'FORBIDDEN';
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

/**
 * Si una política sigue siendo válida para la definición actual: lo que exige
 * confirmación siempre solo admite `CONFIRM_REQUIRED`, lo reversible admite la
 * decisión del dueño y lo que no declara nivel conserva su política. `FORBIDDEN`
 * nunca ejecuta.
 */
export function isPolicyAllowedFor(
  capability: Pick<
    AiCapabilityDescriptor,
    'effect' | 'actionPolicy' | 'confirmation'
  >,
  policy: AiActionPolicy,
): boolean {
  if (capability.effect !== 'WRITE' || policy === 'FORBIDDEN') {
    return false;
  }
  if (capability.actionPolicy === 'FORBIDDEN') {
    return false;
  }
  if (capability.confirmation === 'ALWAYS') {
    return policy === 'CONFIRM_REQUIRED';
  }
  if (capability.confirmation === 'USER_PREFERENCE') {
    return policy === 'AUTO_ALLOWED' || policy === 'CONFIRM_REQUIRED';
  }
  return capability.actionPolicy === policy;
}
