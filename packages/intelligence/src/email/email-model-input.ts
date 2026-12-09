/**
 * Lo que un correo aporta al modelo, ya recortado (#627). Los techos son una
 * regla del cliente, no un parámetro del despliegue: la configuración
 * `AI_EMAIL_*` puede pedir menos, nunca más que esto.
 */
export const EMAIL_MODEL_CONTENT_MAX_CHARS = 2_500;
export const EMAIL_MODEL_SUBJECT_MAX_CHARS = 300;
export const EMAIL_MODEL_SENDER_MAX_CHARS = 254;

/** Parte del extracto que viaja siempre: el saludo y los primeros datos. */
const EXCERPT_HEAD_SHARE = 0.6;

/** Marca de lo que queda fuera, para que el modelo no lea el texto como continuo. */
const EXCERPT_GAP = '\n…\n';

/**
 * Una línea interesa cuando trae monto, fecha, referencia o últimos 4: lo que
 * la clasificación necesita. Un número suelto de una lista no cuenta.
 */
const PAYMENT_DATA_LINE =
  /(?:rd\$|us\$|\$|€|dop|usd|eur)\s*\d|\d{4,}|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b\d{4}-\d{1,2}-\d{1,2}\b/i;

/**
 * Extracto del cuerpo para el modelo: la cabecera del texto y, del resto, solo
 * las líneas con montos, fechas, referencias o últimos 4. Deja fuera el saludo
 * largo, la publicidad y el pie legal, que no cambian la clasificación.
 */
export function emailModelExcerpt({
  body,
  maxChars,
}: {
  body: string;
  maxChars: number;
}): string {
  const limit = Math.min(maxChars, EMAIL_MODEL_CONTENT_MAX_CHARS);
  if (body.length <= limit) {
    return body;
  }
  const headChars = Math.ceil(limit * EXCERPT_HEAD_SHARE);
  const head = body.slice(0, headChars);
  const figuresBudget = Math.max(0, limit - headChars - EXCERPT_GAP.length);
  const figures = body
    .slice(headChars)
    .split('\n')
    .filter((line) => PAYMENT_DATA_LINE.test(line))
    .join('\n')
    .slice(0, figuresBudget);
  return figures ? `${head}${EXCERPT_GAP}${figures}` : head;
}

/**
 * Remitente y asunto del correo, sin el resto de la cabecera: el clasificador
 * solo necesita saber de dónde viene y de qué habla.
 */
export function emailModelHeaders({
  fromAddress,
  subject,
  maxSenderChars,
  maxSubjectChars,
}: {
  fromAddress: string;
  subject: string;
  maxSenderChars: number;
  maxSubjectChars: number;
}): { from: string; subject: string } {
  return {
    from: fromAddress.slice(
      0,
      Math.min(maxSenderChars, EMAIL_MODEL_SENDER_MAX_CHARS),
    ),
    subject: subject.slice(
      0,
      Math.min(maxSubjectChars, EMAIL_MODEL_SUBJECT_MAX_CHARS),
    ),
  };
}
