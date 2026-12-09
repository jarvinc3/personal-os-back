import { isPolicyAllowedFor, resolveActionPolicy } from './ai-action-policy';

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

describe('acción propuesta desde un correo', () => {
  const reversible = {
    effect: 'WRITE' as const,
    actionPolicy: 'CONFIRM_REQUIRED' as const,
    reversibility: 'REVERSIBLE' as const,
    confirmation: 'USER_PREFERENCE' as const,
  };

  it('siempre confirma, aunque el dueño haya apagado la confirmación', () => {
    expect(
      resolveActionPolicy({
        ...reversible,
        confirmBeforeActions: false,
        emailDerived: true,
      }),
    ).toBe('CONFIRM_REQUIRED');
  });

  it('también confirma cuando la definición solo declara AUTO_ALLOWED', () => {
    expect(
      resolveActionPolicy({
        effect: 'WRITE',
        actionPolicy: 'AUTO_ALLOWED',
        confirmBeforeActions: false,
        emailDerived: true,
      }),
    ).toBe('CONFIRM_REQUIRED');
  });

  it('FORBIDDEN sigue bloqueado aunque venga de un correo', () => {
    expect(
      resolveActionPolicy({
        ...reversible,
        actionPolicy: 'FORBIDDEN',
        confirmBeforeActions: false,
        emailDerived: true,
      }),
    ).toBe('FORBIDDEN');
  });

  it('una lectura no crea acción ni con origen correo', () => {
    expect(
      resolveActionPolicy({
        effect: 'READ',
        confirmBeforeActions: false,
        emailDerived: true,
      }),
    ).toBe('AUTO_ALLOWED');
  });
});

describe('isPolicyAllowedFor con origen correo', () => {
  it('acepta la confirmación que el correo escaló de una escritura sin nivel declarado', () => {
    const withoutLevel = {
      effect: 'WRITE' as const,
      actionPolicy: 'AUTO_ALLOWED' as const,
    };

    expect(
      isPolicyAllowedFor({
        capability: withoutLevel,
        policy: 'CONFIRM_REQUIRED',
        emailDerived: true,
      }),
    ).toBe(true);
    expect(
      isPolicyAllowedFor({
        capability: withoutLevel,
        policy: 'CONFIRM_REQUIRED',
      }),
    ).toBe(false);
  });

  it('no deja pasar una política más débil ni un bloqueo con origen correo', () => {
    const alwaysConfirms = {
      effect: 'WRITE' as const,
      actionPolicy: 'CONFIRM_REQUIRED' as const,
      confirmation: 'ALWAYS' as const,
    };

    expect(
      isPolicyAllowedFor({
        capability: alwaysConfirms,
        policy: 'AUTO_ALLOWED',
        emailDerived: true,
      }),
    ).toBe(false);
    expect(
      isPolicyAllowedFor({
        capability: { effect: 'WRITE', actionPolicy: 'FORBIDDEN' },
        policy: 'CONFIRM_REQUIRED',
        emailDerived: true,
      }),
    ).toBe(false);
  });
});
