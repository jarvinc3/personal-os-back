import { Injectable } from '@nestjs/common';
import type {
  AiActionPolicy,
  AiCapabilityDescriptor,
} from '@personal-os/contracts';
import { resolveActionPolicy } from './ai-action-policy';

/** Lo que decide la política de una propuesta. */
export type ActionPolicyDecisionInput = {
  capability: AiCapabilityDescriptor;
  /** `ai.confirmBeforeActions`; sin la preferencia se propone. */
  confirmBeforeActions?: boolean;
  /** La acción nació de un correo: siempre confirma. */
  emailDerived?: boolean;
};

@Injectable()
export class AiActionPolicyService {
  /**
   * Sin la preferencia del dueño, una escritura reversible se propone: el
   * silencio nunca aplica un cambio por su cuenta.
   */
  decide({
    capability,
    confirmBeforeActions = true,
    emailDerived = false,
  }: ActionPolicyDecisionInput): AiActionPolicy {
    return resolveActionPolicy({
      effect: capability.effect,
      ...(capability.actionPolicy
        ? { actionPolicy: capability.actionPolicy }
        : {}),
      ...(capability.reversibility
        ? { reversibility: capability.reversibility }
        : {}),
      ...(capability.confirmation
        ? { confirmation: capability.confirmation }
        : {}),
      confirmBeforeActions,
      emailDerived,
    });
  }
}
