import {
  emailMessageLink,
  emptyEmailSource,
  isEmailDerivedSignalType,
} from './ai-action-source';

describe('isEmailDerivedSignalType', () => {
  it('reconoce la señal que nace del correo', () => {
    expect(isEmailDerivedSignalType('FINANCE.TRANSACTION_DETECTED')).toBe(true);
  });

  it('no inventa un correo para otra señal', () => {
    expect(isEmailDerivedSignalType('OTRO')).toBe(false);
  });
});

describe('emptyEmailSource', () => {
  it('deja los cuatro datos en null', () => {
    expect(emptyEmailSource()).toEqual({
      subject: null,
      sender: null,
      receivedAt: null,
      link: null,
    });
  });
});

describe('emailMessageLink', () => {
  it('arma el enlace a la hoja del correo', () => {
    expect(emailMessageLink('https://web.test', 'email-1')).toBe(
      'https://web.test/intelligence?sheet=intelligence-message&sheetId=email-1',
    );
  });

  it('ignora la barra final de la base', () => {
    expect(emailMessageLink('https://web.test/', 'email-1')).toBe(
      'https://web.test/intelligence?sheet=intelligence-message&sheetId=email-1',
    );
  });
});
