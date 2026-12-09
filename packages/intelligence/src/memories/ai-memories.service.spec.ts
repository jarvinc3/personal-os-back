import type { AiMemory } from '@personal-os/database';
import type { PrismaService } from '@personal-os/database';
import { AiMemoriesService } from './ai-memories.service';
import { shiftUtcMonths } from '../shared/utc-months';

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

function setup(rows: AiMemory[] = []) {
  const store = new Map(rows.map((row) => [row.id, row]));
  const prisma = {
    aiMemory: {
      findFirst: jest.fn(({ where }) => {
        const row = store.get(where.id);
        return Promise.resolve(row?.userId === where.userId ? row : null);
      }),
      findMany: jest.fn(() => Promise.resolve([...store.values()])),
      create: jest.fn(({ data: fields }) => {
        const row = memory({ ...fields, id: 'memory-1' });
        store.set(row.id, row);
        return Promise.resolve(row);
      }),
      update: jest.fn(({ where, data: changes }) => {
        const row = { ...store.get(where.id)!, ...changes } as AiMemory;
        store.set(row.id, row);
        return Promise.resolve(row);
      }),
      delete: jest.fn(({ where }) => {
        store.delete(where.id);
        return Promise.resolve();
      }),
      deleteMany: jest.fn(() => {
        const count = store.size;
        store.clear();
        return Promise.resolve({ count });
      }),
      count: jest.fn(({ where }) =>
        Promise.resolve(
          [...store.values()].filter((row) => row.userId === where.userId)
            .length,
        ),
      ),
      updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
    },
  };
  const service = new AiMemoriesService(prisma as unknown as PrismaService);
  return { service, prisma, store };
}

describe('AiMemoriesService', () => {
  it('propone el dato sin confirmar y lo normaliza', async () => {
    const { service, prisma } = setup();

    const proposal = await service.propose({
      userId: 'user-1',
      moduleSlug: 'finance',
      conversationId: 'conversation-1',
      content: '  El café   va en Comida ',
    });

    expect(proposal).toMatchObject({
      content: 'El café va en Comida',
      confirmed: false,
      moduleSlug: 'finance',
    });
    expect(prisma.aiMemory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ confirmed: false }),
      }),
    );
  });

  it('rechaza un dato sensible sin guardarlo', async () => {
    const { service, prisma } = setup();

    await expect(
      service.propose({
        userId: 'user-1',
        moduleSlug: null,
        conversationId: null,
        content: 'Mi tarjeta 1234567890123456',
      }),
    ).rejects.toThrow('No guardo números de cuenta ni de tarjeta.');
    expect(prisma.aiMemory.create).not.toHaveBeenCalled();
  });

  it('editar el dato lo deja confirmado', async () => {
    const { service } = setup([memory()]);

    const updated = await service.update(
      'user-1',
      'memory-1',
      'El café va en Ocio',
    );

    expect(updated).toMatchObject({
      content: 'El café va en Ocio',
      confirmed: true,
    });
  });

  it('confirmar una propuesta la deja confirmada y repetirlo no cambia nada', async () => {
    const { service } = setup([memory()]);

    const confirmed = await service.confirm('user-1', 'memory-1');
    const repeated = await service.confirm('user-1', 'memory-1');

    expect(confirmed.confirmed).toBe(true);
    expect(repeated.confirmed).toBe(true);
  });

  it('descartar borra la propuesta', async () => {
    const { service, store } = setup([memory()]);

    await service.discard('user-1', 'memory-1');

    expect(store.has('memory-1')).toBe(false);
  });

  it('no toca la memoria de otro usuario', async () => {
    const { service } = setup([memory({ userId: 'user-2' })]);

    await expect(service.confirm('user-1', 'memory-1')).rejects.toMatchObject({
      status: 404,
    });
    await expect(service.remove('user-1', 'memory-1')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('el contexto solo incluye confirmadas del módulo o generales', async () => {
    const { service, prisma } = setup([
      memory({ id: 'pending', confirmed: false }),
      memory({ id: 'finance', confirmed: true }),
      memory({ id: 'general', confirmed: true, moduleSlug: null }),
    ]);

    await service.contextFor({ userId: 'user-1', moduleSlug: 'finance' });

    const where = prisma.aiMemory.findMany.mock.calls[0]?.[0]?.where;
    expect(where).toEqual({
      userId: 'user-1',
      confirmed: true,
      OR: [{ moduleSlug: 'finance' }, { moduleSlug: null }],
    });
  });

  it('marca el uso de las memorias que entraron al turno', async () => {
    const { service, prisma } = setup();

    await service.markUsed('user-1', ['memory-1', 'memory-2']);
    await service.markUsed('user-1', []);

    expect(prisma.aiMemory.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.aiMemory.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1', id: { in: ['memory-1', 'memory-2'] } },
      }),
    );
  });

  it('marca sin usar la memoria sin uso reciente y no la borra', async () => {
    const now = new Date();
    const { service, store } = setup([
      memory({
        id: 'idle',
        confirmed: true,
        lastUsedAt: null,
        createdAt: shiftUtcMonths(now, -7),
      }),
      memory({
        id: 'recent',
        confirmed: true,
        lastUsedAt: shiftUtcMonths(now, -1),
        createdAt: shiftUtcMonths(now, -12),
      }),
    ]);

    const listed = await service.list({ userId: 'user-1' });

    expect(listed.find((row) => row.id === 'idle')?.unused).toBe(true);
    expect(listed.find((row) => row.id === 'recent')?.unused).toBe(false);
    expect(store.size).toBe(2);
  });

  it('cuenta y borra todas las memorias de la cuenta', async () => {
    const { service } = setup([memory(), memory({ id: 'memory-2' })]);

    expect(await service.countForUser('user-1')).toBe(2);
    expect(await service.wipeForUser('user-1')).toBe(2);
  });
});
