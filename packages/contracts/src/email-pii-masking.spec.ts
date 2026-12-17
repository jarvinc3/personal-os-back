import {
  ACCOUNT_MASK_PREFIX,
  DOCUMENT_PLACEHOLDER,
  EMAIL_PLACEHOLDER,
  HOLDER_PLACEHOLDER,
  PHONE_PLACEHOLDER,
  maskEmailPii,
} from './email-pii-masking';

describe('maskEmailPii', () => {
  it('enmascara el nombre del titular con variantes de mayúsculas, tildes y orden', () => {
    const holderNames = ['María José Pérez Gómez'];

    expect(
      maskEmailPii({
        text: 'Estimada Srta. maria jose perez gomez, su cuenta está activa.',
        holderNames,
      }),
    ).toBe(`Estimada Srta. ${HOLDER_PLACEHOLDER}, su cuenta está activa.`);
    expect(
      maskEmailPii({
        text: 'Hola PEREZ GOMEZ, MARIA JOSE.',
        holderNames,
      }),
    ).toBe(`Hola ${HOLDER_PLACEHOLDER}.`);
    expect(
      maskEmailPii({
        text: 'Hola PEREZ/MARIA JOSE.',
        holderNames,
      }),
    ).toBe(`Hola ${HOLDER_PLACEHOLDER}.`);
    expect(
      maskEmailPii({
        text: 'Firmado: MARIA J. PEREZ GOMEZ.',
        holderNames,
      }),
    ).toBe(`Firmado: ${HOLDER_PLACEHOLDER}.`);
    expect(
      maskEmailPii({ text: 'Comercio: MARIA JOSE PEREZ GOMEZ', holderNames }),
    ).toBe(`Comercio: ${HOLDER_PLACEHOLDER}`);
  });

  it('conserva un nombre que no es del titular', () => {
    expect(
      maskEmailPii({
        text: 'Beneficiario: LUIS MIGUEL SANTOS',
        holderNames: ['Maria Perez'],
      }),
    ).toBe('Beneficiario: LUIS MIGUEL SANTOS');
  });

  it('enmascara correos personales y conserva el remitente bancario', () => {
    const masked = maskEmailPii({
      text: 'Escribe a Maria.Personal@Gmail.com o responde a Alertas@bhd.com.do.',
      holderEmails: ['maria.personal@gmail.com'],
      preserveEmailDomains: ['bhd.com.do'],
    });

    expect(masked).toBe(
      `Escribe a ${EMAIL_PLACEHOLDER} o responde a Alertas@bhd.com.do.`,
    );
    expect(masked).not.toContain('Maria.Personal@Gmail.com');
  });

  it('enmascara el correo del titular aunque su dominio se conserve', () => {
    expect(
      maskEmailPii({
        text: 'Titular: maria@bhd.com.do',
        holderEmails: ['maria@bhd.com.do'],
        preserveEmailDomains: ['bhd.com.do'],
      }),
    ).toBe(`Titular: ${EMAIL_PLACEHOLDER}`);
  });

  it('enmascara cédulas, documentos enmascarados y teléfonos', () => {
    const masked = maskEmailPii({
      text: [
        'Cédula: 001-1234567-8',
        'Identificación: 00112345678',
        'No. de identificación XXX-XXXX-3695',
        'Teléfono: 809-555-1234',
        'Móvil: +1 (829) 555-9876',
        'Contacto: 8495550000',
      ].join('\n'),
    });

    expect(masked).toBe(
      [
        `Cédula: ${DOCUMENT_PLACEHOLDER}`,
        `Identificación: ${DOCUMENT_PLACEHOLDER}`,
        `No. de identificación ${DOCUMENT_PLACEHOLDER}`,
        `Teléfono: ${PHONE_PLACEHOLDER}`,
        `Móvil: ${PHONE_PLACEHOLDER}`,
        `Contacto: ${PHONE_PLACEHOLDER}`,
      ].join('\n'),
    );
  });

  it('enmascara cuentas y tarjetas largas conservando los últimos 4', () => {
    const masked = maskEmailPii({
      text: [
        'Producto origen: DO00BCBH000000000XXXXXXX1001',
        'Producto destino: XXXXXXXXXXXX2468',
        'Tarjeta: 53*************9876',
        'Cuenta: 4111-1111-1111-1234',
        'Ahorro: XXXXXXX-001-6',
        'Otra: 4111 1111 1111 5678',
      ].join('\n'),
    });

    expect(masked).toBe(
      [
        `Producto origen: ${ACCOUNT_MASK_PREFIX}1001`,
        `Producto destino: ${ACCOUNT_MASK_PREFIX}2468`,
        `Tarjeta: ${ACCOUNT_MASK_PREFIX}9876`,
        `Cuenta: ${ACCOUNT_MASK_PREFIX}1234`,
        `Ahorro: ${ACCOUNT_MASK_PREFIX}0016`,
        `Otra: ${ACCOUNT_MASK_PREFIX}5678`,
      ].join('\n'),
    );
  });

  it('conserva montos, moneda, comercio, fecha, estado, referencia y últimos 4', () => {
    const text = [
      'Estimado(a): MARIA PEREZ',
      'Comercio: PAYPAL *UBER BV',
      'Estado: Aprobada',
      'Monto: RD$70.00 Peso dominicano',
      'Fecha: 09/12/2026',
      'Número de confirmación: M01-1111-2222-3333-4',
      'Número de referencia: 8095550123',
      'Tarjeta terminada en 5615',
      'Cuenta: 1234567890123456',
      'Ahorro: DO00BCBH000000000XXXXXXX1001',
    ].join('\n');

    const masked = maskEmailPii({ text, holderNames: ['Maria Perez'] });

    expect(masked).toContain(`${HOLDER_PLACEHOLDER}`);
    expect(masked).toContain('PAYPAL *UBER BV');
    expect(masked).toContain('Aprobada');
    expect(masked).toContain('RD$70.00');
    expect(masked).toContain('09/12/2026');
    expect(masked).toContain('M01-1111-2222-3333-4');
    expect(masked).toContain('8095550123');
    expect(masked).toContain('terminada en 5615');
    expect(masked).toContain(`${ACCOUNT_MASK_PREFIX}3456`);
    expect(masked).toContain(`${ACCOUNT_MASK_PREFIX}1001`);
    expect(masked).not.toContain('1234567890123456');
  });

  it('es idempotente sobre un texto ya enmascarado', () => {
    const once = maskEmailPii({
      text: 'Hola MARIA PEREZ, escribe a maria@gmail.com, cuenta 1234567890123456, tel 809-555-1234, cédula 001-1234567-8.',
      holderNames: ['Maria Perez'],
    });

    expect(
      maskEmailPii({
        text: once,
        holderNames: ['Maria Perez'],
      }),
    ).toBe(once);
  });

  it('no toca un texto sin datos personales', () => {
    const text = 'Cargo de RD$1,250.00 en Comercio el 02/12/2026.';

    expect(maskEmailPii({ text })).toBe(text);
  });
});
