import type {
  AiCapabilityDefinition,
  AiExecutionContext,
} from '@personal-os/contracts';
import { AiDataDeletionService } from './ai-data-deletion.service';
import { AiKnowledgeAiCapabilities } from './ai-knowledge-ai-capabilities';

const CONTEXT: AiExecutionContext = {
  userId: 'user-1',
  invocationId: 'action-1',
  correlationId: 'conversation-1',
};

function createProvider({
  moduleEnabled = true,
  counts = {
    knowledge: 2,
    memories: 3,
    messages: 4,
    conversations: 1,
    actions: 5,
  },
}: {
  moduleEnabled?: boolean;
  counts?: Record<string, number>;
} = {}) {
  const prisma = {
    userModule: {
      findFirst: jest
        .fn()
        .mockResolvedValue(moduleEnabled ? { id: 'um-ai' } : null),
    },
    aiKnowledge: { count: jest.fn().mockResolvedValue(counts.knowledge) },
    aiMemory: { count: jest.fn().mockResolvedValue(counts.memories) },
    aiEmailMessage: { count: jest.fn().mockResolvedValue(counts.messages) },
    aiConversation: {
      count: jest.fn().mockResolvedValue(counts.conversations),
    },
    aiAction: { count: jest.fn().mockResolvedValue(counts.actions) },
  };
  const deletion = {
    deleteMyData: jest.fn().mockResolvedValue({
      deleted: true,
      deletedMessages: 4,
      detachedVerifications: 0,
      detachedObservations: 0,
      deletedConversations: 1,
      deletedActions: 4,
      deletedViewSuggestions: 0,
      deletedSampleImports: 0,
    }),
    streamExportForUser: jest.fn(
      async (userId: string, write: (chunk: string) => Promise<void>) => {
        await write(
          `{"exportedAt":"2026-12-10T00:00:00.000Z","userId":"${userId}",`,
        );
        await write(
          '"memories":[{"id":"memory-1","content":"El café va en Comida"}]}',
        );
      },
    ),
  };
  const knowledge = {
    listForUser: jest.fn().mockResolvedValue({ personal: [], global: [] }),
  };
  const provider = new AiKnowledgeAiCapabilities(
    prisma as never,
    deletion as unknown as AiDataDeletionService,
    knowledge as never,
  );
  return { provider, prisma, deletion, knowledge };
}

function definitionOf(
  provider: AiKnowledgeAiCapabilities,
  capabilityId = 'ai_knowledge_delete',
): AiCapabilityDefinition {
  const definition = provider
    .describe()
    .find((candidate) => candidate.id === capabilityId);
  if (!definition) {
    throw new Error(`El módulo de IA no declara ${capabilityId}`);
  }
  return definition;
}

describe('el agente borra el conocimiento de IA', () => {
  it('declara el borrado irreversible, con confirmación obligatoria y sin deshacer', () => {
    const { provider } = createProvider();
    const definition = definitionOf(provider);

    expect(definition).toMatchObject({
      id: 'ai_knowledge_delete',
      moduleSlug: 'ai',
      effect: 'WRITE',
      reversibility: 'IRREVERSIBLE',
      confirmation: 'ALWAYS',
      title: 'Borrar el conocimiento de IA',
    });
    expect(definition.undo).toBeUndefined();
    expect(typeof definition.preview).toBe('function');
  });

  it('ofrece exportar antes de borrar y cuenta lo que se va', async () => {
    const { provider } = createProvider();
    const preview = await definitionOf(provider).preview?.(CONTEXT, {});

    expect(preview?.total).toBe(15);
    expect(preview?.summary).toBe(
      'Se borran tus datos de IA: 1 conversación, 3 memorias, 4 correos analizados, 2 datos de conocimiento y 5 acciones del agente',
    );
    expect(preview?.warnings.join(' ')).toContain('Exportar');
    expect(preview?.warnings.join(' ')).toContain('no se puede deshacer');
  });

  it('conserva la fila de su propia acción al borrar', async () => {
    const { provider, deletion } = createProvider();
    const output = await definitionOf(provider).handler?.(CONTEXT, {});

    expect(output).toMatchObject({ deleted: true, deletedActions: 4 });
    expect(deletion.deleteMyData).toHaveBeenCalledWith('user-1', {
      keepActionIds: ['action-1'],
    });
  });

  it('no ofrece la acción cuando el módulo de IA está apagado', async () => {
    const { provider } = createProvider({ moduleEnabled: false });

    await expect(provider.isAvailable(CONTEXT)).resolves.toBe(false);
  });

  it('rechaza argumentos que la acción no declara', () => {
    const { provider } = createProvider();

    expect(() => definitionOf(provider).validateInput({})).not.toThrow();
    expect(() =>
      definitionOf(provider).validateInput({ confirmed: true }),
    ).toThrow();
  });
});

describe('el agente consulta y exporta el conocimiento de IA', () => {
  it('lista el conocimiento propio y global con los campos mínimos', async () => {
    const { provider, knowledge } = createProvider();
    knowledge.listForUser.mockResolvedValue({
      personal: [
        {
          id: 'knowledge-1',
          scope: 'USER',
          userId: 'user-1',
          knowledgeType: 'EMAIL_SENDER',
          knowledgeKey: 'avisos@banco.com',
          state: 'STABLE',
          payload: { label: { semanticType: 'FIN_TRANSACTION' } },
          messagesSeen: 4,
          rejectedMessages: 0,
          distinctUsers: 1,
          humanVerifiedCount: 2,
          promotedBy: null,
          projectorVersion: 'projector-v1',
          policyVersion: 'policy-v1',
          normalizerVersion: 'normalizer-v1',
          sanitizerVersion: 'sanitizer-v1',
          firstSeenAt: new Date('2026-12-01T00:00:00.000Z'),
          lastSeenAt: new Date('2026-12-09T00:00:00.000Z'),
          updatedAt: new Date('2026-12-10T00:00:00.000Z'),
        },
      ],
      global: [],
    });

    const output = await provider.execute(CONTEXT, 'ai_knowledge_list', {});
    const personal = output.personal as Array<Record<string, unknown>>;

    expect(knowledge.listForUser).toHaveBeenCalledWith('user-1');
    expect(personal).toEqual([
      {
        id: 'knowledge-1',
        scope: 'USER',
        knowledgeType: 'EMAIL_SENDER',
        knowledgeKey: 'avisos@banco.com',
        state: 'STABLE',
        payload: { label: { semanticType: 'FIN_TRANSACTION' } },
        messagesSeen: 4,
        humanVerifiedCount: 2,
        promotedBy: null,
        updatedAt: '2026-12-10T00:00:00.000Z',
      },
    ]);
  });

  it('acota la lista a 50 por alcance', async () => {
    const { provider, knowledge } = createProvider();
    const rows = Array.from({ length: 55 }, (_, index) => ({
      id: `knowledge-${index}`,
      scope: 'USER',
      knowledgeType: 'EMAIL_SENDER',
      knowledgeKey: `sender-${index}`,
      state: 'STABLE',
      payload: {},
      messagesSeen: 1,
      humanVerifiedCount: 0,
      promotedBy: null,
      updatedAt: new Date('2026-12-10T00:00:00.000Z'),
    }));
    knowledge.listForUser.mockResolvedValue({ personal: rows, global: rows });

    const output = await provider.execute(CONTEXT, 'ai_knowledge_list', {});

    expect(output.personal).toHaveLength(50);
    expect(output.global).toHaveLength(50);
  });

  it('exporta en JSON solo los datos del usuario autenticado', async () => {
    const { provider, deletion } = createProvider();

    const output = await provider.execute(CONTEXT, 'ai_knowledge_export', {});

    expect(deletion.streamExportForUser).toHaveBeenCalledWith(
      'user-1',
      expect.any(Function),
    );
    expect(output).toEqual({
      exportedAt: '2026-12-10T00:00:00.000Z',
      userId: 'user-1',
      memories: [{ id: 'memory-1', content: 'El café va en Comida' }],
    });
  });

  it('las lecturas nuevas no piden confirmación ni declaran deshacer', () => {
    const { provider } = createProvider();

    for (const id of ['ai_knowledge_list', 'ai_knowledge_export']) {
      const definition = definitionOf(provider, id);
      expect(definition).toMatchObject({
        moduleSlug: 'ai',
        effect: 'READ',
      });
      expect(definition.actionPolicy).toBeUndefined();
      expect(definition.confirmation).toBeUndefined();
      expect(definition.undo).toBeUndefined();
    }
  });
});
