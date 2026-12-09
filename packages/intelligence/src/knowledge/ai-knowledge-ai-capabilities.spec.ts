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
  };
  const provider = new AiKnowledgeAiCapabilities(
    prisma as never,
    deletion as unknown as AiDataDeletionService,
  );
  return { provider, prisma, deletion };
}

function definitionOf(
  provider: AiKnowledgeAiCapabilities,
): AiCapabilityDefinition {
  const [definition] = provider.describe();
  if (!definition) {
    throw new Error('El módulo de IA no declara su acción');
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
