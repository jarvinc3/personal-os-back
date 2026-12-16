import type {
  AiCapabilityDefinition,
  AiExecutionContext,
  JsonObject,
} from '@personal-os/contracts';
import type { AiMemory, PrismaService } from '@personal-os/database';
import { AiMemoriesAiCapabilities } from './ai-memories-ai-capabilities';
import { AiMemoriesService } from './ai-memories.service';

const CONTEXT: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'action-1',
  correlationId: 'conversation-1',
};

const EXECUTED_AT = new Date('2026-12-16T12:00:00.000Z');

function memory(overrides: Partial<AiMemory> = {}): AiMemory {
  return {
    id: 'memory-1',
    userId: 'user-1',
    moduleSlug: 'finance',
    content: 'El café va en Comida',
    conversationId: 'conversation-1',
    confirmed: false,
    lastUsedAt: null,
    createdAt: new Date('2026-12-09T10:00:00Z'),
    updatedAt: new Date('2026-12-09T10:00:00Z'),
    ...overrides,
  };
}

function setup({
  rows = [memory()],
  moduleEnabled = true,
}: {
  rows?: AiMemory[];
  moduleEnabled?: boolean;
} = {}) {
  const store = new Map(rows.map((row) => [row.id, row]));
  const prisma = {
    userModule: {
      findFirst: jest
        .fn()
        .mockResolvedValue(moduleEnabled ? { id: 'um-ai' } : null),
    },
    aiMemory: {
      findFirst: jest.fn(({ where }) => {
        const row = where.id ? store.get(where.id) : null;
        return Promise.resolve(row && row.userId === where.userId ? row : null);
      }),
      findMany: jest.fn(({ where }) =>
        Promise.resolve(
          [...store.values()].filter(
            (row) =>
              row.userId === where.userId &&
              (!where.moduleSlug || row.moduleSlug === where.moduleSlug) &&
              (where.confirmed === undefined ||
                row.confirmed === where.confirmed),
          ),
        ),
      ),
      update: jest.fn(({ where, data: changes }) => {
        const row = { ...store.get(where.id)!, ...changes } as AiMemory;
        store.set(row.id, row);
        return Promise.resolve(row);
      }),
      delete: jest.fn(({ where }) => {
        store.delete(where.id);
        return Promise.resolve();
      }),
      count: jest.fn(({ where }) =>
        Promise.resolve(
          [...store.values()].filter(
            (row) =>
              row.userId === where.userId &&
              (where.confirmed === undefined ||
                row.confirmed === where.confirmed),
          ).length,
        ),
      ),
    },
  };
  const service = new AiMemoriesService(prisma as unknown as PrismaService);
  const provider = new AiMemoriesAiCapabilities(
    service,
    prisma as unknown as PrismaService,
  );
  return { provider, service, prisma, store };
}

function definitionOf(
  provider: AiMemoriesAiCapabilities,
  capabilityId: string,
): AiCapabilityDefinition {
  const definition = provider
    .describe()
    .find((candidate) => candidate.id === capabilityId);
  if (!definition) {
    throw new Error(`El módulo de IA no declara ${capabilityId}`);
  }
  return definition;
}

describe('capacidades de memorias del agente', () => {
  it('declara las cinco herramientas con su confirmación y reversibilidad', () => {
    const { provider } = setup();
    const byId = new Map(
      provider.describe().map((definition) => [definition.id, definition]),
    );

    expect([...byId.keys()]).toEqual([
      'ai_memory_list',
      'ai_memory_update',
      'ai_memory_confirm',
      'ai_memory_discard',
      'ai_memory_delete',
    ]);
    expect(byId.get('ai_memory_list')?.effect).toBe('READ');
    for (const id of ['ai_memory_update', 'ai_memory_confirm']) {
      expect(byId.get(id)).toMatchObject({
        moduleSlug: 'ai',
        effect: 'WRITE',
        reversibility: 'REVERSIBLE',
        confirmation: 'USER_PREFERENCE',
      });
      expect(typeof byId.get(id)?.undo).toBe('function');
      expect(typeof byId.get(id)?.undoCheck).toBe('function');
      expect(typeof byId.get(id)?.preview).toBe('function');
    }
    for (const id of ['ai_memory_discard', 'ai_memory_delete']) {
      expect(byId.get(id)).toMatchObject({
        moduleSlug: 'ai',
        effect: 'WRITE',
        reversibility: 'IRREVERSIBLE',
        confirmation: 'ALWAYS',
      });
      expect(byId.get(id)?.undo).toBeUndefined();
      expect(typeof byId.get(id)?.preview).toBe('function');
    }
  });

  it('lista las memorias propias sin pedir confirmación', async () => {
    const { provider } = setup({
      rows: [
        memory(),
        memory({ id: 'memory-2', content: 'Mi cumpleaños es el 5 de marzo' }),
      ],
    });

    const output = await provider.execute(CONTEXT, 'ai_memory_list', {});
    const memories = output.memories as Array<Record<string, unknown>>;

    expect(memories).toHaveLength(2);
    expect(memories[0]).toMatchObject({
      id: 'memory-1',
      content: 'El café va en Comida',
      confirmed: false,
    });
  });

  it('filtra el listado por estado pendiente', async () => {
    const { provider } = setup({
      rows: [
        memory({ id: 'pending', confirmed: false }),
        memory({ id: 'confirmed', confirmed: true }),
      ],
    });

    const output = await provider.execute(CONTEXT, 'ai_memory_list', {
      status: 'PENDING',
    });

    expect(
      (output.memories as Array<{ id: string }>).map(({ id }) => id),
    ).toEqual(['pending']);
  });

  it('edita una memoria, muestra la vista previa y deshace al estado anterior', async () => {
    const { provider, store } = setup();
    const definition = definitionOf(provider, 'ai_memory_update');
    const preview = await definition.preview?.(CONTEXT, {
      memoryId: 'memory-1',
      content: 'El café va en Ocio',
    });

    expect(preview).toMatchObject({
      total: 1,
      warnings: [],
    });
    expect(preview?.summary).toContain('El café va en Ocio');

    const output = await definition.handler?.(CONTEXT, {
      memoryId: 'memory-1',
      content: 'El café va en Ocio',
    });
    expect(output).toMatchObject({
      content: 'El café va en Ocio',
      confirmed: true,
      previous: { content: 'El café va en Comida', confirmed: false },
    });
    expect(store.get('memory-1')?.confirmed).toBe(true);

    const undoInput = {
      payload: { memoryId: 'memory-1', content: 'El café va en Ocio' },
      appliedResult: output as JsonObject | null,
      executedAt: EXECUTED_AT,
    };
    await expect(
      definition.undoCheck?.(CONTEXT, undoInput),
    ).resolves.toBeNull();
    const undone = await definition.undo?.(CONTEXT, undoInput);
    expect(undone).toMatchObject({
      memoryId: 'memory-1',
      content: 'El café va en Comida',
      confirmed: false,
      restored: true,
    });
    expect(store.get('memory-1')?.content).toBe('El café va en Comida');
  });

  it('no deshace la edición si la memoria cambió o se borró', async () => {
    const { provider, store } = setup();
    const definition = definitionOf(provider, 'ai_memory_update');
    const output = await definition.handler?.(CONTEXT, {
      memoryId: 'memory-1',
      content: 'El café va en Ocio',
    });
    const undoInput = {
      payload: { memoryId: 'memory-1', content: 'El café va en Ocio' },
      appliedResult: output as JsonObject | null,
      executedAt: EXECUTED_AT,
    };

    store.set('memory-1', memory({ content: 'Otra cosa', confirmed: true }));
    await expect(definition.undoCheck?.(CONTEXT, undoInput)).resolves.toBe(
      'UNDO_TARGET_CHANGED',
    );

    store.delete('memory-1');
    await expect(definition.undoCheck?.(CONTEXT, undoInput)).resolves.toBe(
      'UNDO_TARGET_MISSING',
    );
  });

  it('rechaza contenido sensible en la vista previa y al ejecutar', async () => {
    const { provider, store } = setup();
    const definition = definitionOf(provider, 'ai_memory_update');

    await expect(
      definition.preview?.(CONTEXT, {
        memoryId: 'memory-1',
        content: 'Mi tarjeta 1234567890123456',
      }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_INVALID_ARGUMENTS' });
    await expect(
      definition.handler?.(CONTEXT, {
        memoryId: 'memory-1',
        content: 'Mi tarjeta 1234567890123456',
      }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_INVALID_ARGUMENTS' });
    expect(store.get('memory-1')?.content).toBe('El café va en Comida');
  });

  it('confirma una propuesta y la deshace devolviéndola a pendiente', async () => {
    const { provider, store } = setup();
    const definition = definitionOf(provider, 'ai_memory_confirm');
    const preview = await definition.preview?.(CONTEXT, {
      memoryId: 'memory-1',
    });
    expect(preview?.summary).toContain('Se confirma la memoria');

    const output = await definition.handler?.(CONTEXT, {
      memoryId: 'memory-1',
    });
    expect(output).toMatchObject({
      id: 'memory-1',
      confirmed: true,
      previous: { content: 'El café va en Comida', confirmed: false },
    });
    expect(store.get('memory-1')?.confirmed).toBe(true);

    const undone = await definition.undo?.(CONTEXT, {
      payload: { memoryId: 'memory-1' },
      appliedResult: output as JsonObject | null,
      executedAt: EXECUTED_AT,
    });
    expect(undone).toMatchObject({ confirmed: false, restored: true });
    expect(store.get('memory-1')?.confirmed).toBe(false);
  });

  it('confirma sin cambios una memoria ya confirmada y su deshacer no la desconfirma', async () => {
    const { provider, store } = setup({
      rows: [memory({ confirmed: true })],
    });
    const definition = definitionOf(provider, 'ai_memory_confirm');

    const output = await definition.handler?.(CONTEXT, {
      memoryId: 'memory-1',
    });
    expect(output).toMatchObject({
      confirmed: true,
      previous: { confirmed: true },
    });
    await definition.undo?.(CONTEXT, {
      payload: { memoryId: 'memory-1' },
      appliedResult: output as JsonObject | null,
      executedAt: EXECUTED_AT,
    });
    expect(store.get('memory-1')?.confirmed).toBe(true);
  });

  it('mapa el tope de 100 confirmadas a MEMORY_LIMIT_REACHED', async () => {
    const full = Array.from({ length: 100 }, (_, index) =>
      memory({
        id: `confirmed-${index}`,
        confirmed: true,
        content: `Dato ${index}`,
      }),
    );
    full.push(memory({ id: 'pending', confirmed: false }));
    const { provider, store } = setup({ rows: full });
    const definition = definitionOf(provider, 'ai_memory_confirm');

    await expect(
      definition.handler?.(CONTEXT, { memoryId: 'pending' }),
    ).rejects.toMatchObject({ code: 'MEMORY_LIMIT_REACHED' });
    expect(store.get('pending')?.confirmed).toBe(false);
  });

  it('descarta una propuesta con aviso irreversible y vista previa del dato', async () => {
    const { provider, store } = setup();
    const definition = definitionOf(provider, 'ai_memory_discard');
    const preview = await definition.preview?.(CONTEXT, {
      memoryId: 'memory-1',
    });

    expect(preview?.total).toBe(1);
    expect(preview?.examples).toEqual([
      { label: 'Memoria', detail: 'El café va en Comida' },
    ]);
    expect(preview?.warnings[0]).toContain('no se puede deshacer');

    const output = await definition.handler?.(CONTEXT, {
      memoryId: 'memory-1',
    });
    expect(output).toEqual({ discarded: true, memoryId: 'memory-1' });
    expect(store.has('memory-1')).toBe(false);
  });

  it('borra una memoria con aviso irreversible y vista previa del dato', async () => {
    const { provider, store } = setup({
      rows: [memory({ confirmed: true })],
    });
    const definition = definitionOf(provider, 'ai_memory_delete');
    const preview = await definition.preview?.(CONTEXT, {
      memoryId: 'memory-1',
    });

    expect(preview?.summary).toContain('Se borra la memoria');
    expect(preview?.examples).toEqual([
      { label: 'Memoria', detail: 'El café va en Comida' },
    ]);
    expect(preview?.warnings[0]).toContain('no se puede deshacer');

    await definition.handler?.(CONTEXT, { memoryId: 'memory-1' });
    expect(store.has('memory-1')).toBe(false);
  });

  it('trata una memoria ajena o inexistente como no encontrada', async () => {
    const { provider } = setup({
      rows: [memory({ id: 'foreign', userId: 'user-2' })],
    });

    for (const id of [
      'ai_memory_update',
      'ai_memory_confirm',
      'ai_memory_discard',
      'ai_memory_delete',
    ]) {
      const definition = definitionOf(provider, id);
      const args =
        id === 'ai_memory_update'
          ? { memoryId: 'foreign', content: 'Otra cosa' }
          : { memoryId: 'foreign' };
      await expect(definition.preview?.(CONTEXT, args)).rejects.toMatchObject({
        code: 'MEMORY_NOT_FOUND',
      });
      await expect(definition.handler?.(CONTEXT, args)).rejects.toMatchObject({
        code: 'MEMORY_NOT_FOUND',
      });
    }
  });

  it('no ofrece las acciones cuando el módulo de IA está apagado', async () => {
    const { provider } = setup({ moduleEnabled: false });

    await expect(provider.isAvailable(CONTEXT)).resolves.toBe(false);
  });
});
