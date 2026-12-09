import { resolveActionPolicy } from './ai-action-policy';

describe('resolveActionPolicy', () => {
  const reversible = {
    effect: 'WRITE' as const,
    actionPolicy: 'CONFIRM_REQUIRED' as const,
    reversibility: 'REVERSIBLE' as const,
    confirmation: 'USER_PREFERENCE' as const,
  };
  const irreversible = {
    effect: 'WRITE' as const,
    actionPolicy: 'CONFIRM_REQUIRED' as const,
    reversibility: 'IRREVERSIBLE' as const,
    confirmation: 'ALWAYS' as const,
  };

  it('una lectura nunca pide confirmación', () => {
    expect(
      resolveActionPolicy({ effect: 'READ', confirmBeforeActions: true }),
    ).toBe('AUTO_ALLOWED');
    expect(
      resolveActionPolicy({ effect: 'READ', confirmBeforeActions: false }),
    ).toBe('AUTO_ALLOWED');
  });

  it('una escritura reversible sigue la preferencia del usuario', () => {
    expect(
      resolveActionPolicy({ ...reversible, confirmBeforeActions: true }),
    ).toBe('CONFIRM_REQUIRED');
    expect(
      resolveActionPolicy({ ...reversible, confirmBeforeActions: false }),
    ).toBe('AUTO_ALLOWED');
  });

  it('lo irreversible o que mueve saldo siempre confirma', () => {
    expect(
      resolveActionPolicy({ ...irreversible, confirmBeforeActions: true }),
    ).toBe('CONFIRM_REQUIRED');
    expect(
      resolveActionPolicy({ ...irreversible, confirmBeforeActions: false }),
    ).toBe('CONFIRM_REQUIRED');
  });

  it('FORBIDDEN bloquea aunque la escritura sea reversible y el usuario no quiera confirmar', () => {
    expect(
      resolveActionPolicy({
        ...reversible,
        actionPolicy: 'FORBIDDEN',
        confirmBeforeActions: false,
      }),
    ).toBe('FORBIDDEN');
  });

  it('una escritura sin nivel declarado conserva su política o queda cerrada', () => {
    expect(
      resolveActionPolicy({
        effect: 'WRITE',
        actionPolicy: 'AUTO_ALLOWED',
        confirmBeforeActions: false,
      }),
    ).toBe('AUTO_ALLOWED');
    expect(
      resolveActionPolicy({ effect: 'WRITE', confirmBeforeActions: false }),
    ).toBe('FORBIDDEN');
  });
});
