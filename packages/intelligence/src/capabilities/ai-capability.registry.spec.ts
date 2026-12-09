import type {
  AiCapabilityDefinition,
  AiCapabilityProvider,
  AiChoiceOption,
  AiExecutionContext,
  JsonObject,
  JsonValue,
} from '@personal-os/contracts';
import { AI_ACTION_POLICY_VERSION } from '@personal-os/contracts';
import { AiCapabilityError } from '@personal-os/contracts';
import { AiActionsRepository } from '../actions/infrastructure/ai-actions.repository';
import { aiActionArgumentDigest } from '../actions/application/ai-action-argument-digest';
import { AiCapabilityRegistry } from './ai-capability.registry';

const context: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'invocation-1',
  correlationId: 'correlation-1',
};

function definition(
  moduleSlug: string,
  id = `${moduleSlug}.lookup`,
  overrides: Partial<AiCapabilityDefinition> = {},
): AiCapabilityDefinition {
  return {
    id,
    moduleSlug,
    version: 1,
    description: `Look up ${moduleSlug} information`,
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
    outputSchema: {
      type: 'object',
      properties: { result: { type: 'string' } },
    },
    effect: 'READ',
    ...overrides,
    validateInput(value: unknown): JsonObject {
      if (
        typeof value !== 'object' ||
        value === null ||
        Array.isArray(value) ||
        typeof (value as Record<string, unknown>).query !== 'string'
      ) {
        throw new Error('query must be a string');
      }
      return value as JsonObject;
    },
    validateOutput(value: unknown): JsonValue {
      if (
        typeof value !== 'object' ||
        value === null ||
        Array.isArray(value) ||
        typeof (value as Record<string, unknown>).result !== 'string'
      ) {
        throw new Error('result must be a string');
      }
      return value as JsonObject;
    },
  };
}

function createRegistry(actionClaimed = false) {
  const actions = {
    findClaimedForExecution: jest
      .fn()
      .mockResolvedValue(actionClaimed ? { id: 'action-1' } : null),
  };
  return {
    registry: new AiCapabilityRegistry(
      actions as unknown as AiActionsRepository,
    ),
    actions,
  };
}

function provider(
  moduleSlug: string,
  options: {
    available?: boolean;
    output?: unknown;
    definitions?: AiCapabilityDefinition[];
    context?: JsonObject;
    entityOptions?: readonly AiChoiceOption[] | null;
  } = {},
) {
  const execute = jest
    .fn()
    .mockResolvedValue(options.output ?? { result: 'ok' });
  const instance: AiCapabilityProvider = {
    moduleSlug,
    describe: () => options.definitions ?? [definition(moduleSlug)],
    isAvailable: jest.fn(() => options.available ?? true),
    execute,
    readContext: jest.fn(() =>
      Promise.resolve(options.context ?? { moduleSlug }),
    ),
    ...(options.entityOptions === undefined
      ? {}
      : {
          listEntityOptions: jest.fn(() =>
            Promise.resolve(options.entityOptions ?? null),
          ),
        }),
  };
  return { instance, execute };
}

describe('AiCapabilityRegistry', () => {
  it('discovers module capabilities with descriptions and schemas', () => {
    const { registry } = createRegistry();
    registry.register(provider('finance').instance);
    const [capability] = registry.discover();
    expect(capability).toMatchObject({
      id: 'finance.lookup',
      moduleSlug: 'finance',
      description: 'Look up finance information',
      inputSchema: expect.objectContaining({ required: ['query'] }),
      outputSchema: expect.any(Object),
    });
    expect(capability).not.toHaveProperty('validateInput');
  });

  it('executes a registered capability using validated arguments', async () => {
    const { registry } = createRegistry();
    const { instance, execute } = provider('finance');
    registry.register(instance);
    await expect(
      registry.execute(context, 'finance.lookup', { query: 'account' }),
    ).resolves.toEqual({ result: 'ok' });
    expect(execute).toHaveBeenCalledWith(context, 'finance.lookup', {
      query: 'account',
    });
  });

  it('rejects invalid arguments before the module provider runs', async () => {
    const { registry } = createRegistry();
    const { instance, execute } = provider('finance');
    registry.register(instance);
    await expect(
      registry.execute(context, 'finance.lookup', { query: 42 }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_INVALID_ARGUMENTS' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('rejects provider output that does not match its schema contract', async () => {
    const { registry } = createRegistry();
    registry.register(provider('finance', { output: { result: 3 } }).instance);
    await expect(
      registry.execute(context, 'finance.lookup', { query: 'account' }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_INVALID_OUTPUT' });
  });

  it('rejects duplicate capability ids without disturbing existing entries', () => {
    const { registry } = createRegistry();
    registry.register(
      provider('finance', {
        definitions: [definition('finance', 'shared.lookup')],
      }).instance,
    );
    expect(() =>
      registry.register(
        provider('users', {
          definitions: [definition('users', 'shared.lookup')],
        }).instance,
      ),
    ).toThrow(AiCapabilityError);
    expect(registry.discover()).toHaveLength(1);
  });

  it('returns a typed unavailable error while keeping other modules usable', async () => {
    const { registry } = createRegistry();
    registry.register(provider('offline', { available: false }).instance);
    registry.register(provider('users').instance);
    await expect(
      registry.execute(context, 'offline.lookup', { query: 'x' }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_UNAVAILABLE' });
    await expect(
      registry.execute(context, 'users.lookup', { query: 'x' }),
    ).resolves.toEqual({ result: 'ok' });
  });

  it('delegates context lookup to the owning module provider', async () => {
    const { registry } = createRegistry();
    registry.register(
      provider('finance', { context: { accounts: [] } }).instance,
    );
    await expect(registry.readContext(context, 'finance')).resolves.toEqual({
      accounts: [],
    });
  });

  it('toma las opciones de entidad del primer proveedor disponible que las declare', async () => {
    const { registry } = createRegistry();
    registry.register(provider('finance', { entityOptions: null }).instance);
    registry.register(
      provider('users', {
        entityOptions: [{ value: 'account-1', label: 'Efectivo' }],
      }).instance,
    );

    await expect(
      registry.listEntityOptions(context, 'account'),
    ).resolves.toEqual([{ value: 'account-1', label: 'Efectivo' }]);
  });

  it('devuelve null cuando ningún proveedor disponible maneja el tipo de entidad', async () => {
    const { registry } = createRegistry();
    registry.register(provider('finance', { entityOptions: null }).instance);

    await expect(
      registry.listEntityOptions(context, 'institution'),
    ).resolves.toBeNull();
  });

  it('rejects mutating definitions without an explicit policy', () => {
    const { registry } = createRegistry();
    const mutating = definition('finance', 'finance.change', {
      effect: 'WRITE',
    });
    expect(() =>
      registry.register(
        provider('finance', { definitions: [mutating] }).instance,
      ),
    ).toThrow(AiCapabilityError);
  });

  it('blocks every write without a persisted claimed action', async () => {
    const { registry, actions } = createRegistry();
    const execute = jest.fn().mockResolvedValue({ result: 'changed' });
    registry.register({
      moduleSlug: 'finance',
      describe: () => [
        definition('finance', 'finance.change', {
          effect: 'WRITE',
          actionPolicy: 'CONFIRM_REQUIRED',
        }),
      ],
      execute,
    });

    await expect(
      registry.execute(context, 'finance.change', { query: 'value' }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_MUTATION_POLICY_REQUIRED' });
    expect(execute).not.toHaveBeenCalled();
    expect(actions.findClaimedForExecution).not.toHaveBeenCalled();
  });

  it('executes a write only when the action is claimed and args match its digest', async () => {
    const { registry, actions } = createRegistry(true);
    const execute = jest.fn().mockResolvedValue({ result: 'changed' });
    registry.register({
      moduleSlug: 'finance',
      describe: () => [
        definition('finance', 'finance.change', {
          effect: 'WRITE',
          actionPolicy: 'CONFIRM_REQUIRED',
        }),
      ],
      execute,
    });
    const writeContext: AiExecutionContext = {
      ...context,
      authorization: {
        actionId: 'action-1',
        capabilityId: 'finance.change',
        argumentDigest: aiActionArgumentDigest({ query: 'value' }),
        policyVersion: AI_ACTION_POLICY_VERSION,
        decision: 'CONFIRM_REQUIRED',
      },
    };

    await expect(
      registry.execute(writeContext, 'finance.change', { query: 'value' }),
    ).resolves.toEqual({ result: 'changed' });
    expect(actions.findClaimedForExecution).toHaveBeenCalledWith({
      id: 'action-1',
      userId: context.userId,
      actionType: 'finance.change',
      policy: 'CONFIRM_REQUIRED',
      policyVersion: AI_ACTION_POLICY_VERSION,
      argumentDigest: aiActionArgumentDigest({ query: 'value' }),
    });
    expect(execute).toHaveBeenCalledTimes(1);
  });
});

describe('acciones declaradas una sola vez', () => {
  function declaredWrite(
    overrides: Partial<AiCapabilityDefinition> = {},
  ): AiCapabilityDefinition {
    return definition('finance', 'finance.change', {
      effect: 'WRITE',
      actionPolicy: 'CONFIRM_REQUIRED',
      handler: jest.fn(),
      ...overrides,
    });
  }

  it('rechaza una escritura declarada sin reversibilidad ni confirmación', () => {
    const { registry } = createRegistry();

    expect(() =>
      registry.register(
        provider('finance', {
          definitions: [declaredWrite({ title: 'Cambiar el tope' })],
        }).instance,
      ),
    ).toThrow(/Invalid capability definition from finance/);
  });

  it('rechaza una acción declarada sin título en español', () => {
    const { registry } = createRegistry();

    expect(() =>
      registry.register(
        provider('finance', {
          definitions: [
            declaredWrite({
              title: '   ',
              reversibility: 'REVERSIBLE',
              confirmation: 'USER_PREFERENCE',
            }),
          ],
        }).instance,
      ),
    ).toThrow(/Invalid capability definition from finance/);
  });

  it('rechaza una acción irreversible que deja la confirmación al usuario', () => {
    const { registry } = createRegistry();

    expect(() =>
      registry.register(
        provider('finance', {
          definitions: [
            declaredWrite({
              title: 'Borrar un presupuesto',
              reversibility: 'IRREVERSIBLE',
              confirmation: 'USER_PREFERENCE',
            }),
          ],
        }).instance,
      ),
    ).toThrow(/Invalid capability definition from finance/);
  });

  it('ejecuta el manejador de la definición en vez del proveedor', async () => {
    const { registry } = createRegistry(true);
    const handler = jest.fn().mockResolvedValue({ result: 'declared' });
    const { instance, execute } = provider('finance', {
      definitions: [
        definition('finance', 'finance.change', {
          effect: 'WRITE',
          actionPolicy: 'CONFIRM_REQUIRED',
          title: 'Cambiar el tope',
          reversibility: 'REVERSIBLE',
          confirmation: 'USER_PREFERENCE',
          handler,
          undo: jest.fn().mockResolvedValue({ result: 'undone' }),
          undoCheck: jest.fn().mockResolvedValue(null),
        }),
      ],
      output: { result: 'provider' },
    });
    registry.register(instance);

    const writeContext: AiExecutionContext = {
      ...context,
      authorization: {
        actionId: 'action-1',
        capabilityId: 'finance.change',
        argumentDigest: aiActionArgumentDigest({ query: 'value' }),
        policyVersion: AI_ACTION_POLICY_VERSION,
        decision: 'CONFIRM_REQUIRED',
      },
    };

    await expect(
      registry.execute(writeContext, 'finance.change', { query: 'value' }),
    ).resolves.toEqual({ result: 'declared' });
    expect(handler).toHaveBeenCalledWith(writeContext, { query: 'value' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('rechaza una acción reversible que no declara su inversa', () => {
    const { registry } = createRegistry();

    expect(() =>
      registry.register(
        provider('finance', {
          definitions: [
            declaredWrite({
              title: 'Cambiar el tope',
              reversibility: 'REVERSIBLE',
              confirmation: 'USER_PREFERENCE',
            }),
          ],
        }).instance,
      ),
    ).toThrow(/Invalid capability definition from finance/);
  });

  it('acepta una acción reversible sin deshacer cuando lo declara', () => {
    const { registry } = createRegistry();

    expect(() =>
      registry.register(
        provider('finance', {
          definitions: [
            declaredWrite({
              title: 'Descartar las alertas',
              reversibility: 'REVERSIBLE',
              confirmation: 'USER_PREFERENCE',
              undoOffered: false,
            }),
          ],
        }).instance,
      ),
    ).not.toThrow();
    expect(
      registry.discover('finance').map((descriptor) => ({
        id: descriptor.id,
        undoable: descriptor.undoable,
        undoOffered: descriptor.undoOffered,
      })),
    ).toEqual([{ id: 'finance.change', undoable: false, undoOffered: false }]);
  });

  it('rechaza declarar sin deshacer y con inversa a la vez', () => {
    const { registry } = createRegistry();

    expect(() =>
      registry.register(
        provider('finance', {
          definitions: [
            declaredWrite({
              title: 'Descartar las alertas',
              reversibility: 'REVERSIBLE',
              confirmation: 'USER_PREFERENCE',
              undoOffered: false,
              undo: jest.fn().mockResolvedValue({ result: 'restored' }),
              undoCheck: jest.fn().mockResolvedValue(null),
            }),
          ],
        }).instance,
      ),
    ).toThrow(/Invalid capability definition from finance/);
  });

  it('rechaza una acción irreversible que dice no ofrecer deshacer', () => {
    const { registry } = createRegistry();

    expect(() =>
      registry.register(
        provider('finance', {
          definitions: [
            declaredWrite({
              title: 'Pagar una cuota',
              reversibility: 'IRREVERSIBLE',
              confirmation: 'ALWAYS',
              undoOffered: false,
            }),
          ],
        }).instance,
      ),
    ).toThrow(/Invalid capability definition from finance/);
  });

  it('deshace con la inversa declarada y responde lo que quedó', async () => {
    const { registry } = createRegistry();
    const undo = jest.fn().mockResolvedValue({ result: 'restored' });
    const undoCheck = jest.fn().mockResolvedValue(null);
    registry.register(
      provider('finance', {
        definitions: [
          declaredWrite({
            title: 'Cambiar el tope',
            reversibility: 'REVERSIBLE',
            confirmation: 'USER_PREFERENCE',
            undo,
            undoCheck,
          }),
        ],
      }).instance,
    );
    const input = {
      payload: { query: 'value' },
      appliedResult: { result: 'ok' },
      executedAt: new Date('2026-12-09T10:00:00Z'),
    };

    await expect(
      registry.undo(context, 'finance.change', input),
    ).resolves.toEqual({ undone: { result: 'restored' } });
    expect(undoCheck).toHaveBeenCalledWith(context, input);
    expect(undo).toHaveBeenCalledWith(context, input);
  });

  it('no deshace si el registro tocado cambió', async () => {
    const { registry } = createRegistry();
    const undo = jest.fn().mockResolvedValue({ result: 'restored' });
    registry.register(
      provider('finance', {
        definitions: [
          declaredWrite({
            title: 'Cambiar el tope',
            reversibility: 'REVERSIBLE',
            confirmation: 'USER_PREFERENCE',
            undo,
            undoCheck: jest.fn().mockResolvedValue('UNDO_TARGET_CHANGED'),
          }),
        ],
      }).instance,
    );

    await expect(
      registry.undo(context, 'finance.change', {
        payload: { query: 'value' },
        appliedResult: null,
        executedAt: new Date('2026-12-09T10:00:00Z'),
      }),
    ).resolves.toEqual({ blocked: 'UNDO_TARGET_CHANGED' });
    expect(undo).not.toHaveBeenCalled();
  });

  it('rechaza deshacer una capacidad que no declara inversa', async () => {
    const { registry } = createRegistry();
    registry.register(provider('finance').instance);

    await expect(
      registry.undo(context, 'finance.lookup', {
        payload: { query: 'value' },
        appliedResult: null,
        executedAt: new Date('2026-12-09T10:00:00Z'),
      }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_UNDO_NOT_DECLARED' });
  });
});

describe('comprobar el deshacer de una página', () => {
  const input = {
    payload: { query: 'value' },
    appliedResult: null,
    executedAt: new Date('2026-12-09T10:00:00Z'),
  };
  const items = [
    { actionId: 'action-1', input },
    { actionId: 'action-2', input },
  ];

  function batchWrite(
    overrides: Partial<AiCapabilityDefinition> = {},
  ): AiCapabilityDefinition {
    return definition('finance', 'finance.change', {
      effect: 'WRITE',
      actionPolicy: 'CONFIRM_REQUIRED',
      title: 'Cambiar el tope',
      reversibility: 'REVERSIBLE',
      confirmation: 'USER_PREFERENCE',
      handler: jest.fn(),
      undo: jest.fn().mockResolvedValue({ result: 'restored' }),
      undoCheck: jest.fn().mockResolvedValue(null),
      ...overrides,
    });
  }

  it('usa la comprobación agrupada declarada para toda la página', async () => {
    const { registry } = createRegistry();
    const undoCheck = jest.fn();
    const undoCheckBatch = jest.fn().mockResolvedValue(
      new Map([
        ['action-1', null],
        ['action-2', 'UNDO_TARGET_CHANGED'],
      ] as const),
    );
    registry.register(
      provider('finance', {
        definitions: [batchWrite({ undoCheck, undoCheckBatch })],
      }).instance,
    );

    const verdicts = await registry.undoCheckBatch(
      context,
      'finance.change',
      items,
    );

    expect(undoCheckBatch).toHaveBeenCalledWith(context, items);
    expect(undoCheck).not.toHaveBeenCalled();
    expect(verdicts).toEqual(
      new Map([
        ['action-1', null],
        ['action-2', 'UNDO_TARGET_CHANGED'],
      ]),
    );
  });

  it('pregunta fila por fila cuando la capacidad no declara la comprobación agrupada', async () => {
    const { registry } = createRegistry();
    const undoCheck = jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce('UNDO_TARGET_MISSING');
    registry.register(
      provider('finance', { definitions: [batchWrite({ undoCheck })] })
        .instance,
    );

    const verdicts = await registry.undoCheckBatch(
      context,
      'finance.change',
      items,
    );

    expect(undoCheck).toHaveBeenCalledTimes(2);
    expect(verdicts).toEqual(
      new Map([
        ['action-1', null],
        ['action-2', 'UNDO_TARGET_MISSING'],
      ]),
    );
  });

  it('rechaza la comprobación agrupada de una capacidad sin inversa', async () => {
    const { registry } = createRegistry();
    registry.register(provider('finance').instance);

    await expect(
      registry.undoCheckBatch(context, 'finance.lookup', items),
    ).rejects.toMatchObject({ code: 'CAPABILITY_UNDO_NOT_DECLARED' });
  });
});

describe('vista previa de lo que afecta una acción', () => {
  const preview = {
    summary: 'Se borra la cuenta Ahorro',
    total: 3,
    examples: [{ label: 'Ahorro' }],
    warnings: ['No se puede deshacer.'],
  };

  function declaredDelete(
    overrides: Partial<AiCapabilityDefinition> = {},
  ): AiCapabilityDefinition {
    return definition('finance', 'finance.account.delete', {
      effect: 'WRITE',
      actionPolicy: 'CONFIRM_REQUIRED',
      title: 'Borrar una cuenta',
      reversibility: 'IRREVERSIBLE',
      confirmation: 'ALWAYS',
      handler: jest.fn(),
      ...overrides,
    });
  }

  it('responde null cuando la definición no declara vista previa', async () => {
    const { registry } = createRegistry();
    registry.register(provider('finance').instance);

    await expect(
      registry.preview(context, 'finance.lookup', { query: 'a' }),
    ).resolves.toBeNull();
  });

  it('calcula la vista previa con los argumentos ya validados', async () => {
    const { registry } = createRegistry();
    const calculate = jest.fn().mockResolvedValue(preview);
    registry.register(
      provider('finance', {
        definitions: [declaredDelete({ preview: calculate })],
      }).instance,
    );

    await expect(
      registry.preview(context, 'finance.account.delete', { query: 'a' }),
    ).resolves.toEqual(preview);
    expect(calculate).toHaveBeenCalledWith(context, { query: 'a' });
  });

  it('rechaza una vista previa que no publica el total o pasa del tope', async () => {
    const { registry } = createRegistry();
    const examples = Array.from({ length: 11 }, (_, index) => ({
      label: `Cuenta ${index}`,
    }));
    const calculate = jest
      .fn()
      .mockResolvedValueOnce({ ...preview, total: -1 })
      .mockResolvedValueOnce({ ...preview, examples });
    registry.register(
      provider('finance', {
        definitions: [declaredDelete({ preview: calculate })],
      }).instance,
    );

    await expect(
      registry.preview(context, 'finance.account.delete', { query: 'a' }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_INVALID_PREVIEW' });
    await expect(
      registry.preview(context, 'finance.account.delete', { query: 'a' }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_INVALID_PREVIEW' });
  });

  it('no acepta la vista previa en una lectura', () => {
    const { registry } = createRegistry();

    expect(() =>
      registry.register(
        provider('finance', {
          definitions: [
            definition('finance', 'finance.lookup', {
              preview: jest.fn().mockResolvedValue(preview),
            }),
          ],
        }).instance,
      ),
    ).toThrow(/Invalid capability definition from finance/);
  });
});
