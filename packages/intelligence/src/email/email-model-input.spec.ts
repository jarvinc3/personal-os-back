import {
  EMAIL_MODEL_CONTENT_MAX_CHARS,
  EMAIL_MODEL_SENDER_MAX_CHARS,
  EMAIL_MODEL_SUBJECT_MAX_CHARS,
  emailModelExcerpt,
  emailModelHeaders,
} from './email-model-input';

/** Cuerpo largo con el dato al final: el extracto lo rescata y deja el relleno. */
const LONG_BODY = [
  'Estimado cliente:',
  'Le informamos que su tarjeta terminada en 4321 registró un consumo.',
  'El cargo se aplicará en su próxima factura.',
  ...Array.from(
    { length: 200 },
    () => 'Línea de relleno sin datos de interés.',
  ),
  'Cierre del relleno.',
  'Monto: RD$1,250.00',
  'Fecha: 02/12/2026',
  'Referencia: 998877',
  'No responda a este correo. Este mensaje y su contenido son confidenciales.',
].join('\n');

describe('emailModelExcerpt', () => {
  it('deja intacto un cuerpo que ya cabe en el tope', () => {
    const body = 'Cargo de RD$1,250.00 en Comercio. Fecha: 02/12/2026.';

    expect(emailModelExcerpt({ body, maxChars: 2_500 })).toBe(body);
  });

  it('no pasa de su techo aunque la configuración pida más', () => {
    const excerpt = emailModelExcerpt({ body: LONG_BODY, maxChars: 24_000 });

    expect(excerpt.length).toBeLessThanOrEqual(EMAIL_MODEL_CONTENT_MAX_CHARS);
    expect(LONG_BODY.length).toBeGreaterThan(EMAIL_MODEL_CONTENT_MAX_CHARS);
  });

  it('respeta un tope menor que el del cliente', () => {
    const excerpt = emailModelExcerpt({ body: LONG_BODY, maxChars: 400 });

    expect(excerpt.length).toBeLessThanOrEqual(400);
  });

  it('rescata las líneas con monto, fecha y referencia del resto del cuerpo', () => {
    const excerpt = emailModelExcerpt({
      body: LONG_BODY,
      maxChars: EMAIL_MODEL_CONTENT_MAX_CHARS,
    });

    expect(excerpt).toContain('Monto: RD$1,250.00');
    expect(excerpt).toContain('Fecha: 02/12/2026');
    expect(excerpt).toContain('Referencia: 998877');
  });

  it('deja fuera el relleno y el pie que no trae datos', () => {
    const excerpt = emailModelExcerpt({
      body: LONG_BODY,
      maxChars: EMAIL_MODEL_CONTENT_MAX_CHARS,
    });

    expect(excerpt).toContain('Estimado cliente:');
    expect(excerpt).not.toContain('Cierre del relleno.');
    expect(excerpt).not.toContain('No responda a este correo');
    expect(excerpt.startsWith('Estimado cliente:')).toBe(true);
  });

  it('marca el hueco cuando el cuerpo se recorta', () => {
    const excerpt = emailModelExcerpt({
      body: LONG_BODY,
      maxChars: EMAIL_MODEL_CONTENT_MAX_CHARS,
    });

    expect(excerpt).toContain('…');
  });

  it('se queda con la cabecera cuando el resto no trae datos', () => {
    const body = `${'Texto sin números ni fechas. '.repeat(200)}Fin.`;

    const excerpt = emailModelExcerpt({ body, maxChars: 500 });

    expect(excerpt.length).toBeLessThanOrEqual(500);
    expect(excerpt).not.toContain('…');
    expect(excerpt.startsWith('Texto sin números ni fechas.')).toBe(true);
  });

  it('no inventa contenido cuando el cuerpo viene vacío', () => {
    expect(emailModelExcerpt({ body: '', maxChars: 2_500 })).toBe('');
  });
});

describe('emailModelHeaders', () => {
  it('recorta el asunto y el remitente a su techo', () => {
    const headers = emailModelHeaders({
      fromAddress: `${'a'.repeat(400)}@banco.test`,
      subject: 'Aviso '.repeat(200),
      maxSenderChars: 1_000,
      maxSubjectChars: 1_000,
    });

    expect(headers.from).toHaveLength(EMAIL_MODEL_SENDER_MAX_CHARS);
    expect(headers.subject).toHaveLength(EMAIL_MODEL_SUBJECT_MAX_CHARS);
  });

  it('respeta un tope menor que el del cliente', () => {
    const headers = emailModelHeaders({
      fromAddress: 'alertas@banco.test',
      subject: 'Cargo en tu tarjeta',
      maxSenderChars: 5,
      maxSubjectChars: 5,
    });

    expect(headers).toEqual({ from: 'alert', subject: 'Cargo' });
  });

  it('solo devuelve remitente y asunto: no hay destinatarios ni cabeceras', () => {
    const headers = emailModelHeaders({
      fromAddress: 'alertas@banco.test',
      subject: 'Cargo en tu tarjeta',
      maxSenderChars: 320,
      maxSubjectChars: 1_000,
    });

    expect(Object.keys(headers).sort()).toEqual(['from', 'subject']);
  });
});
