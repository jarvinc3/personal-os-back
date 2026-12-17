import { maskEmailPii } from '@personal-os/contracts';

/** Perfil mínimo usado para enmascarar texto de correo en las vistas del agente. */
export type EmailTextViewMasking = {
  readonly holderNames?: readonly string[];
  readonly holderEmails?: readonly string[];
  readonly preserveEmailDomains?: readonly string[];
};

/** Enmascara un texto de correo con el perfil del titular y los dominios bancarios. */
export function maskEmailTextView(
  text: string,
  masking: EmailTextViewMasking,
): string {
  return maskEmailPii({
    text,
    holderNames: masking.holderNames,
    holderEmails: masking.holderEmails,
    preserveEmailDomains: masking.preserveEmailDomains,
  });
}
