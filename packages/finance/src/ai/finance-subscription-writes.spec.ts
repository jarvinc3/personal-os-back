import { NotFoundException } from '@nestjs/common';
import type { AiExecutionContext } from '@personal-os/contracts';
import { FinanceAiCapabilities } from './finance-ai-capabilities';
import {
  SUBSCRIPTION_ID,
  UNKNOWN_ID,
  asFacade,
  createFakeFacade,
  fakeSubscription,
} from './finance-ai-spec-helpers';

const CONTEXT: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

const PAYLOAD = { subscriptionId: SUBSCRIPTION_ID };

function createProvider() {
  const facade = createFakeFacade();
  const provider = new FinanceAiCapabilities(
    { getAnalyticsSummary: jest.fn() } as never,
    {
      userModule: { findFirst: jest.fn().mockResolvedValue({ id: 'um-1' }) },
      user: {
        findUnique: jest.fn().mockResolvedValue({ timezone: 'UTC' }),
      },
    } as never,
    { lookup: jest.fn() } as never,
    asFacade(facade),
  );
  return { provider, facade };
}

function definitionOf(provider: FinanceAiCapabilities, capabilityId: string) {
  const definition = provider
    .describe()
    .find((candidate) => candidate.id === capabilityId);
  if (!definition) {
    throw new Error(`Finance no declara ${capabilityId}`);
  }
  return definition;
}

function undoOf(provider: FinanceAiCapabilities, capabilityId: string) {
  const definition = definitionOf(provider, capabilityId);
  if (!definition.undo || !definition.undoCheck) {
    throw new Error(`${capabilityId} no declara deshacer`);
  }
  return { undo: definition.undo, undoCheck: definition.undoCheck };
}

describe('escrituras de suscripciones para el agente', () => {
  it('declara pausar y reanudar reversibles y el pago de la suscripción irreversible', () => {
    const { provider } = createProvider();

    for (const capabilityId of [
      'finance_subscription_pause',
      'finance_subscription_resume',
    ]) {
      const definition = definitionOf(provider, capabilityId);
      expect({
        capabilityId,
        effect: definition.effect,
        reversibility: definition.reversibility,
        confirmation: definition.confirmation,
      }).toEqual({
        capabilityId,
        effect: 'WRITE',
        reversibility: 'REVERSIBLE',
        confirmation: 'USER_PREFERENCE',
      });
      expect(definition.title?.length).toBeGreaterThan(0);
      expect(undoOf(provider, capabilityId).undo).toBeInstanceOf(Function);
    }

    const payment = definitionOf(
      provider,
      'finance_subscription_payment_record',
    );
    expect(payment).toMatchObject({
      effect: 'WRITE',
      reversibility: 'IRREVERSIBLE',
      confirmation: 'ALWAYS',
    });
    expect(payment.undo).toBeUndefined();
    expect(payment.undoCheck).toBeUndefined();
  });

  it('descarta las alertas como reversible y sin deshacer en el historial', () => {
    const { provider } = createProvider();
    const definition = definitionOf(
      provider,
      'finance_subscription_alert_dismiss',
    );

    expect(definition).toMatchObject({
      effect: 'WRITE',
      reversibility: 'REVERSIBLE',
      confirmation: 'USER_PREFERENCE',
      undoOffered: false,
    });
    expect(definition.undo).toBeUndefined();
    expect(definition.undoCheck).toBeUndefined();
  });

  it('pausa una suscripción y la deshace reanudándola', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_subscription_pause',
      PAYLOAD,
    )) as Record<string, unknown>;

    expect(facade.pauseSubscription).toHaveBeenCalledWith(
      'user-1',
      SUBSCRIPTION_ID,
    );
    expect(output).toMatchObject({
      subscriptionId: SUBSCRIPTION_ID,
      status: 'PAUSED',
      amount: '900.00',
    });

    const { undo } = undoOf(provider, 'finance_subscription_pause');
    await undo(CONTEXT, { payload: PAYLOAD, appliedResult: output });

    expect(facade.resumeSubscription).toHaveBeenCalledWith(
      'user-1',
      SUBSCRIPTION_ID,
    );
  });

  it('reanuda una suscripción y la deshace pausándola', async () => {
    const { provider, facade } = createProvider();
    facade.resumeSubscription.mockResolvedValueOnce(
      fakeSubscription({ status: 'ACTIVE' }),
    );

    await provider.execute(CONTEXT, 'finance_subscription_resume', PAYLOAD);
    expect(facade.resumeSubscription).toHaveBeenCalledWith(
      'user-1',
      SUBSCRIPTION_ID,
    );

    const { undo } = undoOf(provider, 'finance_subscription_resume');
    await undo(CONTEXT, { payload: PAYLOAD, appliedResult: null });

    expect(facade.pauseSubscription).toHaveBeenCalledWith(
      'user-1',
      SUBSCRIPTION_ID,
    );
  });

  it('no deshace la pausa si alguien ya reanudó la suscripción', async () => {
    const { provider, facade } = createProvider();
    const { undoCheck } = undoOf(provider, 'finance_subscription_pause');
    facade.getSubscription.mockResolvedValueOnce(
      fakeSubscription({ status: 'ACTIVE' }),
    );

    await expect(
      undoCheck(CONTEXT, { payload: PAYLOAD, appliedResult: null }),
    ).resolves.toBe('UNDO_TARGET_CHANGED');
  });

  it('no deshace la pausa si la suscripción ya no existe', async () => {
    const { provider, facade } = createProvider();
    const { undoCheck } = undoOf(provider, 'finance_subscription_pause');
    facade.getSubscription.mockRejectedValueOnce(
      new NotFoundException('Suscripción no encontrada'),
    );

    await expect(
      undoCheck(CONTEXT, { payload: PAYLOAD, appliedResult: null }),
    ).resolves.toBe('UNDO_TARGET_MISSING');
  });

  it('descarta todas las alertas y devuelve cuántas fueron', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_subscription_alert_dismiss',
      {},
    )) as Record<string, unknown>;

    expect(facade.dismissAllSubscriptionAlerts).toHaveBeenCalledWith('user-1');
    expect(output).toEqual({ dismissed: 2 });
  });

  it('registra el pago con el importe de la suscripción cuando no se indica', async () => {
    const { provider, facade } = createProvider();

    const output = (await provider.execute(
      CONTEXT,
      'finance_subscription_payment_record',
      PAYLOAD,
    )) as Record<string, unknown>;

    expect(facade.confirmSubscriptionPayment).toHaveBeenCalledWith(
      'user-1',
      SUBSCRIPTION_ID,
      {},
    );
    expect(output).toMatchObject({
      subscriptionId: SUBSCRIPTION_ID,
      amount: '900.00',
      currency: 'DOP',
    });
  });

  it('un id ajeno responde no encontrado en la pausa y en el pago', async () => {
    const { provider, facade } = createProvider();
    facade.getSubscription.mockRejectedValue(
      new NotFoundException('Suscripción no encontrada'),
    );
    const foreign = { subscriptionId: UNKNOWN_ID };

    await expect(
      provider.execute(CONTEXT, 'finance_subscription_resume', foreign),
    ).rejects.toMatchObject({ code: 'SUBSCRIPTION_NOT_FOUND' });
    await expect(
      provider.execute(CONTEXT, 'finance_subscription_payment_record', foreign),
    ).rejects.toMatchObject({ code: 'SUBSCRIPTION_NOT_FOUND' });
    expect(facade.confirmSubscriptionPayment).not.toHaveBeenCalled();
  });
});
