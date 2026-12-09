import { Injectable } from '@nestjs/common';
import type {
  AiActionPolicy,
  AiCapabilityDescriptor,
} from '@personal-os/contracts';
import { resolveActionPolicy } from './ai-action-policy';

@Injectable()
export class AiActionPolicyService {
  /**
   * Sin la preferencia del dueño, una escritura reversible se propone: el
   * silencio nunca aplica un cambio por su cuenta.
   */
  decide(
    capability: AiCapabilityDescriptor,
    confirmBeforeActions = true,
  ): AiActionPolicy {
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
    });
  }
}
