/** Referencia mínima al correo de origen; nunca el contenido. */
export type AiActionEmailSource = {
  subject: string | null;
  sender: string | null;
  receivedAt: Date | null;
  link: string | null;
};

/** Correo resuelto antes de armar el enlace para la web. */
export type AiActionEmailMessageRef = {
  id: string;
  subject: string;
  fromAddress: string;
  receivedAt: Date;
};

/** El correo de origen, o la certeza de que la acción venía de uno y ya no está. */
export type AiActionEmailResolution =
  | { availability: 'available'; message: AiActionEmailMessageRef }
  | { availability: 'unavailable' };

/**
 * Tipos de señal que hoy nacen de un correo. Los crea el clasificador de
 * correos (`buildFinanceSignal`); si aparece otro origen con el mismo tipo,
 * esta regla deja de alcanzar y hay que ajustar la resolución.
 */
const EMAIL_DERIVED_SIGNAL_TYPES = ['FINANCE.TRANSACTION_DETECTED'] as const;

/** Lo que guarda `ai_signals.source_type` cuando la señal nació de un correo. */
export const EMAIL_MESSAGE_SOURCE_TYPE = 'EMAIL_MESSAGE';

/**
 * El mensaje del que salió una señal, si nació de un correo. Lo decide la fila
 * guardada, no el modelo.
 */
export function signalEmailMessageId(signal: {
  sourceType: string;
  sourceId: string;
}): string | null {
  return signal.sourceType === EMAIL_MESSAGE_SOURCE_TYPE
    ? signal.sourceId
    : null;
}

/** El tipo alcanza para saber que el origen fue un correo, aunque la señal ya no esté. */
export function isEmailDerivedSignalType(signalType: string): boolean {
  return (EMAIL_DERIVED_SIGNAL_TYPES as readonly string[]).includes(signalType);
}

/** Fuente vacía: la acción venía de un correo que ya no existe. */
export function emptyEmailSource(): AiActionEmailSource {
  return { subject: null, sender: null, receivedAt: null, link: null };
}

/** Ruta y hoja de la web que abren el correo; el enlace lo arma el back. */
const EMAIL_MESSAGE_VIEW_PATH = '/intelligence';
const EMAIL_MESSAGE_SHEET = 'intelligence-message';

/** Enlace a la vista del correo del propio usuario. */
export function emailMessageLink(baseUrl: string, messageId: string): string {
  const link = new URL(EMAIL_MESSAGE_VIEW_PATH, baseUrl);
  link.searchParams.set('sheet', EMAIL_MESSAGE_SHEET);
  link.searchParams.set('sheetId', messageId);
  return link.toString();
}
