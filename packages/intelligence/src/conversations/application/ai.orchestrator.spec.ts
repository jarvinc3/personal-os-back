import {
  AiCapabilityError,
  type AiConversationInferencePort,
  type AiConversationMessage,
  type AiConversationStreamRequest,
  type AiCapabilityDescriptor,
  type AiCapabilityRegistryPort,
} from '@personal-os/contracts';
import { AiOrchestrator } from './ai.orchestrator';
import type { AiConversationStreamEvent } from './ai.orchestrator';
import { AiContextAssembler } from './ai-context-assembler';
import { AiConversationStore } from './ai-conversation.store';
import type { AiBudgetService } from './ai-budget.service';
import { aiInvocationContextKey } from './ai-invocation-context-key';
import { questionToolResult } from './ai-question-rules';
import { AI_BUDGET_EXHAUSTED_CODE, AI_BUDGET_USAGE_STATE } from './ai-budget';
import { aiDailyCostLimitError } from '../../inference/application/ai-daily-cost-limit';
import { REQUEST_WRITE_TOOLS_ID } from '../../capabilities/ai-write-tool-grants';
import type { AiChatInferenceService } from '../../inference/application/ai-chat-inference.service';

const readCapability: AiCapabilityDescriptor = {
  id: 'finance_monthly_summary',
  moduleSlug: 'finance',
  version: 1,
  description: 'Monthly finance summary',
  inputSchema: { type: 'object' },
  outputSchema: { type: 'object' },
  effect: 'READ',
};
const writeCapability: AiCapabilityDescriptor = {
  ...readCapability,
  id: 'finance_create_transaction',
  effect: 'WRITE',
  actionPolicy: 'CONFIRM_REQUIRED',
};
const agendaReadCapability: AiCapabilityDescriptor = {
  ...readCapability,
  id: 'agenda_next_event',
  moduleSlug: 'agenda',
};
const agendaWriteCapability: AiCapabilityDescriptor = {
  ...agendaReadCapability,
  id: 'agenda_create_event',
  effect: 'WRITE',
  actionPolicy: 'CONFIRM_REQUIRED',
};

type SetupHarness = ReturnType<typeof setup>;

/** Nombres de las herramientas que vio el modelo en una llamada del turno. */
function toolsOf(request: AiConversationStreamRequest | undefined): string[] {
  return (request?.tools ?? []).map((tool) => tool.name);
}

/** El JSON que recibió el modelo por una llamada del turno ya guardado. */
function toolResult(store: SetupHarness['store'], callId: string): unknown {
  const [turn] = store.appendTurn.mock.calls[0] as [
    {
      messages: Array<{ message: { toolCallId?: string; content: string } }>;
    },
  ];
  const stored = turn.messages.find(
    (message) => message.message.toolCallId === callId,
  );
  if (!stored) {
    throw new Error(`El turno no guardó la llamada ${callId}`);
  }
  return JSON.parse(stored.message.content);
}

/** El resultado guardado de una concesión de escrituras, como lo ve el modelo. */
function grantedToolMessage(moduleSlug: string): AiConversationMessage {
  return {
    role: 'tool',
    name: REQUEST_WRITE_TOOLS_ID,
    toolCallId: `grant-${moduleSlug}`,
    content: JSON.stringify({
      ok: true,
      moduleSlug,
      tools: [`${moduleSlug}_write`],
    }),
  };
}

function setup() {
  const conversation = {
    id: 'conversation-1',
    title: 'Nueva conversación',
    summary: null,
    summaryUpdatedAt: null,
    createdAt: new Date('2026-11-02T10:00:00Z'),
    updatedAt: new Date('2026-11-02T10:00:00Z'),
    messages: [] as Array<
      AiConversationMessage & { id?: string; createdAt?: Date }
    >,
  };
  const store = {
    findOwned: jest.fn().mockResolvedValue(conversation),
    findTurn: jest.fn().mockResolvedValue({ user: null, assistant: null }),
    append: jest.fn().mockResolvedValue(undefined),
    appendTurn: jest.fn().mockResolvedValue({ questionId: null }),
    setTitleFromFirstMessage: jest.fn().mockResolvedValue(undefined),
    setInvocationContext: jest.fn().mockResolvedValue(undefined),
    create: jest.fn().mockResolvedValue({ id: 'conversation-1' }),
    saveSummary: jest.fn().mockResolvedValue(undefined),
    findQuestion: jest.fn().mockResolvedValue(null),
    countUserMessagesAfter: jest.fn().mockResolvedValue(0),
    markQuestionAnswered: jest.fn().mockResolvedValue(true),
  };
  const assembler = {
    assemble: jest.fn(({ history }: { history: never[] }) => [...history]),
  };
  const inference: jest.Mocked<AiConversationInferencePort> = {
    complete: jest.fn(),
    stream: jest.fn(),
    summarize: jest.fn().mockResolvedValue('Resumen privado'),
  };
  const capabilities: jest.Mocked<AiCapabilityRegistryPort> = {
    discover: jest.fn().mockReturnValue([readCapability, writeCapability]),
    validateInput: jest.fn((_capabilityId, args) => args as never),
    execute: jest
      .fn()
      .mockResolvedValue({ expenses: '1250.00', currency: 'DOP' }),
    readContext: jest.fn().mockResolvedValue({ available: true }),
    resolveEntity: jest.fn().mockResolvedValue({ id: 'entity-1' }),
    listEntityOptions: jest.fn().mockResolvedValue([]),
    register: jest.fn(),
  };
  const actions = {
    propose: jest.fn(),
    sourcesForActions: jest.fn().mockResolvedValue(new Map()),
    listForConversation: jest.fn().mockResolvedValue([]),
  };
  const budget = {
    getUsage: jest.fn().mockResolvedValue({
      usedPercent: 10,
      remainingPercent: 90,
      state: AI_BUDGET_USAGE_STATE.NORMAL,
      resetAt: '2026-12-09T04:00:00.000Z',
    }),
    canWrite: jest.fn().mockResolvedValue(true),
  };
  const chatInference = {
    assertCanSpend: jest.fn().mockResolvedValue(undefined),
  };
  const memories = {
    contextFor: jest.fn().mockResolvedValue([]),
    markUsed: jest.fn().mockResolvedValue(undefined),
    propose: jest.fn().mockResolvedValue({
      id: 'memory-1',
      content: 'El café va en Comida',
    }),
  };
  const users = {
    findById: jest.fn().mockResolvedValue({
      preferences: {
        ai: {
          tone: 'concise',
          confirmBeforeActions: true,
          defaultProvider: 'groq',
        },
        regional: { weekStartsOn: 1 },
      },
      locale: 'es-DO',
      timezone: 'America/Santo_Domingo',
      userModules: [{ slug: 'finance', isEnabled: true }],
    }),
  };
  const service = new AiOrchestrator(
    store as unknown as AiConversationStore,
    assembler as unknown as AiContextAssembler,
    inference,
    capabilities,
    actions as never,
    budget as unknown as AiBudgetService,
    chatInference as unknown as AiChatInferenceService,
    memories as never,
    users as never,
  );
  return {
    service,
    budget,
    chatInference,
    memories,
    store,
    assembler,
    users,
    inference,
    capabilities,
    actions,
    conversation,
    events: [] as AiConversationStreamEvent[],
  };
}

describe('AiOrchestrator', () => {
  it('persiste el contexto validado antes de añadir el mensaje', async () => {
    const { service, store, inference } = setup();
    inference.complete.mockResolvedValue({
      content: 'Listo',
      toolCalls: [],
      provider: 'Groq',
      model: 'model-1',
    });
    const context = {
      route: '/finance/products/transactions',
      view: 'transactions',
      entityRef: {
        type: 'transaction',
        id: '00000000-0000-4000-8000-000000000001',
      },
      filters: { month: '2026-11' },
    };
    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: 'contexto',
      context,
    });
    expect(store.setInvocationContext).toHaveBeenCalledWith(
      'user-1',
      'conversation-1',
      context,
      aiInvocationContextKey(context),
    );
  });

  it('persiste la clave canónica al crear una conversación contextual', async () => {
    const { service, store } = setup();
    const context = {
      route: '/finance/products/transactions',
      filters: { month: '2026-11' },
    };

    await service.createConversation('user-1', context);

    expect(store.create).toHaveBeenCalledWith(
      'user-1',
      context,
      aiInvocationContextKey(context),
    );
  });

  it('rechaza una entidad no resuelta antes de persistir contexto o mensaje', async () => {
    const { service, store, capabilities } = setup();
    capabilities.resolveEntity!.mockResolvedValue(null);
    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: 'contexto',
        context: {
          route: '/finance',
          entityRef: {
            type: 'account',
            id: '00000000-0000-4000-8000-000000000002',
          },
        },
      }),
    ).rejects.toThrow('no existe o no pertenece');
    expect(store.setInvocationContext).not.toHaveBeenCalled();
    expect(store.append).not.toHaveBeenCalled();
  });

  it('no re-clasifica una conversación que ya tiene contexto', async () => {
    const { service, store, assembler, inference, conversation } = setup();
    conversation.invocationContext = {
      route: '/finance/planning',
      view: 'planning',
    } as never;
    inference.complete.mockResolvedValue({
      content: 'Listo',
      toolCalls: [],
      provider: 'Groq',
      model: 'model-1',
    });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: 'sigo aquí',
      context: { route: '/finance/transactions', view: 'transactions' },
    });

    expect(store.setInvocationContext).not.toHaveBeenCalled();
    expect(assembler.assemble).toHaveBeenCalledWith(
      expect.objectContaining({
        invocationContext: { route: '/finance/planning', view: 'planning' },
      }),
    );
  });

  it('inyecta al agente la entidad ya resuelta', async () => {
    const { service, assembler, inference } = setup();
    inference.complete.mockResolvedValue({
      content: 'Listo',
      toolCalls: [],
      provider: 'Groq',
      model: 'model-1',
    });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: '¿cómo va esto?',
      context: {
        route: '/finance/planning',
        entityRef: {
          type: 'budget',
          id: '00000000-0000-4000-8000-000000000003',
        },
      },
    });

    expect(assembler.assemble).toHaveBeenCalledWith(
      expect.objectContaining({ entity: { id: 'entity-1' } }),
    );
  });

  it('sigue el turno cuando la entidad guardada ya no existe', async () => {
    const { service, store, assembler, capabilities, inference, conversation } =
      setup();
    conversation.invocationContext = {
      route: '/finance/planning',
      entityRef: {
        type: 'budget',
        id: '00000000-0000-4000-8000-000000000004',
      },
    } as never;
    capabilities.resolveEntity!.mockResolvedValue(null);
    inference.complete.mockResolvedValue({
      content: 'Listo',
      toolCalls: [],
      provider: 'Groq',
      model: 'model-1',
    });

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: '¿cómo va esto?',
      }),
    ).resolves.toMatchObject({ answer: 'Listo' });
    expect(assembler.assemble).toHaveBeenCalledWith(
      expect.objectContaining({ entity: null }),
    );
    expect(store.setInvocationContext).not.toHaveBeenCalled();
  });

  it('descubre capacidades READ, ejecuta una herramienta y devuelve datos reales', async () => {
    const { service, store, inference, capabilities } = setup();
    inference.complete
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          {
            id: 'call-1',
            name: readCapability.id,
            arguments: { month: '2026-11' },
          },
        ],
        provider: 'Groq',
        model: 'model-1',
      })
      .mockResolvedValueOnce({
        content: 'Gastaste RD$1,250 este mes.',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
      });

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: '¿Cuánto gasté?',
      }),
    ).resolves.toMatchObject({
      conversationId: 'conversation-1',
      answer: 'Gastaste RD$1,250 este mes.',
      provider: 'Groq',
    });
    const firstRequest = inference.complete.mock.calls[0][0] as {
      tools: unknown[];
      preferredProvider: string | null;
      inference: {
        userId: string;
        conversationId: string;
        callKey: string;
        task: string;
        turnKey: string;
      };
    };
    expect(firstRequest.tools).toEqual([
      {
        name: readCapability.id,
        description: readCapability.description,
        parameters: readCapability.inputSchema,
        moduleSlug: readCapability.moduleSlug,
        effect: 'READ',
      },
      expect.objectContaining({ name: 'remember_user_data' }),
      expect.objectContaining({ name: 'request_write_tools' }),
      expect.objectContaining({ name: 'ask_user' }),
    ]);
    expect(firstRequest.preferredProvider).toBe('groq');
    expect(firstRequest.inference).toMatchObject({
      userId: 'user-1',
      conversationId: 'conversation-1',
      callKey: '0',
      task: 'AI_CHAT',
    });
    expect(firstRequest.inference.turnKey.length).toBeGreaterThan(0);
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(capabilities.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        correlationId: 'conversation-1',
      }),
      readCapability.id,
      { month: '2026-11' },
    );
    expect(store.appendTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        conversationId: 'conversation-1',
        messages: expect.arrayContaining([
          expect.objectContaining({
            message: expect.objectContaining({
              role: 'tool',
              toolCallId: 'call-1',
            }),
          }),
        ]),
      }),
    );
  });

  it('propone un dato para recordar y lo devuelve en la respuesta', async () => {
    const { service, inference, memories } = setup();
    inference.complete
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          {
            id: 'memory-call-1',
            name: 'remember_user_data',
            arguments: { content: 'El café va en Comida' },
          },
        ],
        provider: 'Groq',
        model: 'model-1',
      })
      .mockResolvedValueOnce({
        content: 'Lo recordaré cuando lo confirmes.',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
      });

    const answer = await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: 'Recuerda que el café va en Comida',
    });

    expect(memories.propose).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: 'El café va en Comida',
      }),
    );
    expect(answer.memoryProposal).toEqual({
      id: 'memory-1',
      content: 'El café va en Comida',
    });
  });

  it('rechaza un dato sensible sin crear la propuesta', async () => {
    const { service, inference, memories } = setup();
    inference.complete
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          {
            id: 'memory-call-1',
            name: 'remember_user_data',
            arguments: { content: 'Mi tarjeta 1234567890123456' },
          },
        ],
        provider: 'Groq',
        model: 'model-1',
      })
      .mockResolvedValueOnce({
        content: 'No puedo guardar eso.',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
      });

    const answer = await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: 'Guarda mi tarjeta',
    });

    expect(memories.propose).not.toHaveBeenCalled();
    expect(answer.memoryProposal).toBeUndefined();
  });

  it('pasa el tono, los valores por defecto y el proveedor del perfil al turno', async () => {
    const { service, assembler, inference } = setup();
    inference.stream.mockResolvedValue({
      content: 'Listo.',
      toolCalls: [],
      provider: 'groq',
      model: 'groq-model',
    });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: '¿Cuánto gasté?',
      onEvent: () => {},
    });

    expect(assembler.assemble).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: 'concise',
        userDefaults: {
          locale: 'es-DO',
          timezone: 'America/Santo_Domingo',
          weekStartsOn: 1,
        },
      }),
    );
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(inference.stream).toHaveBeenCalledWith(
      expect.objectContaining({ preferredProvider: 'groq' }),
    );
  });

  it('envía WRITE a la política y devuelve la acción pendiente sin mutar', async () => {
    const { service, inference, capabilities, actions } = setup();
    inference.complete
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          {
            id: 'write-call-1',
            name: writeCapability.id,
            arguments: { month: '2026-11' },
          },
        ],
        provider: 'Groq',
        model: 'model-1',
      })
      .mockResolvedValueOnce({
        content: 'Puedo hacerlo cuando lo confirmes.',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
      });
    actions.propose.mockResolvedValue({
      outcome: 'PENDING_CONFIRMATION',
      action: {
        id: 'action-1',
        actionType: writeCapability.id,
        originType: 'AGENT_CONVERSATION',
        targetModule: 'finance',
        policy: 'CONFIRM_REQUIRED',
        status: 'PENDING',
        payload: { month: '2026-11' },
        result: null,
        createdAt: new Date('2026-11-02T10:00:00Z'),
      },
    });

    actions.sourcesForActions.mockResolvedValueOnce(
      new Map([
        [
          'action-1',
          {
            subject: 'Cargo en tu tarjeta',
            sender: 'alertas@banco.test',
            receivedAt: new Date('2026-11-02T09:00:00Z'),
            link: 'https://web.test/intelligence?sheet=intelligence-message&sheetId=email-1',
          },
        ],
      ]),
    );

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: 'Haz el cambio',
        context: { route: '/finance/planning' },
      }),
    ).resolves.toMatchObject({
      answer: 'Puedo hacerlo cuando lo confirmes.',
      actions: [
        {
          id: 'action-1',
          origin: 'chat',
          source: {
            subject: 'Cargo en tu tarjeta',
            sender: 'alertas@banco.test',
            receivedAt: new Date('2026-11-02T09:00:00Z'),
            link: 'https://web.test/intelligence?sheet=intelligence-message&sheetId=email-1',
          },
          outcome: 'PENDING_CONFIRMATION',
        },
      ],
    });
    expect(actions.propose.mock.calls[0]).toEqual([
      {
        ctx: expect.objectContaining({ userId: 'user-1' }),
        capability: writeCapability,
        rawArguments: { month: '2026-11' },
        origin: {
          type: 'AGENT_CONVERSATION',
          reference: expect.stringContaining('conversation-1:'),
          conversationId: 'conversation-1',
        },
        model: { provider: 'Groq', model: 'model-1' },
      },
    ]);
    expect(capabilities.execute.mock.calls).toHaveLength(0);
  });

  it('dentro de Finanzas recibe todo Finanzas y ninguna capacidad de otro módulo', async () => {
    const { service, inference, capabilities } = setup();
    capabilities.discover.mockReturnValue([
      readCapability,
      writeCapability,
      agendaReadCapability,
    ]);
    inference.complete.mockResolvedValue({
      content: 'Listo.',
      toolCalls: [],
      provider: 'Groq',
      model: 'model-1',
    });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: '¿Cuánto gasté?',
      context: { route: '/finance/transactions' },
    });

    const firstRequest = inference.complete.mock.calls[0][0] as {
      tools: Array<{ name: string }>;
    };
    const definitions = firstRequest.tools ?? [];
    expect(definitions.map((definition) => definition.name)).toEqual([
      readCapability.id,
      writeCapability.id,
      'remember_user_data',
      'ask_user',
    ]);
  });

  it('el chat general carga las escrituras de un módulo activo en la siguiente iteración', async () => {
    const { service, inference, assembler, store, events } = setup();
    inference.stream
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          {
            id: 'request-call-1',
            name: 'request_write_tools',
            arguments: { moduleSlug: 'finance' },
          },
        ],
        provider: 'Groq',
        model: 'model-1',
      })
      .mockResolvedValueOnce({
        content: 'Puedo registrarlo cuando lo confirmes.',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
      });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: 'Registra el café',
      onEvent: (event) => events.push(event),
    });

    const streamCalls = inference.stream.mock.calls as [
      [AiConversationStreamRequest],
      [AiConversationStreamRequest],
    ];
    expect(toolsOf(streamCalls[0][0])).toEqual([
      readCapability.id,
      'remember_user_data',
      'request_write_tools',
      'ask_user',
    ]);
    expect(toolsOf(streamCalls[1][0])).toEqual([
      readCapability.id,
      writeCapability.id,
      'remember_user_data',
      'ask_user',
    ]);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'tool_end',
        callId: 'request-call-1',
        capabilityId: 'request_write_tools',
        ok: true,
      }),
    );
    // El contexto del turno vuelve a armarse con el módulo recién cargado.
    expect(assembler.assemble).toHaveBeenLastCalledWith(
      expect.objectContaining({
        descriptors: expect.arrayContaining([writeCapability]),
      }),
    );
    expect(toolResult(store, 'request-call-1')).toEqual({
      ok: true,
      moduleSlug: 'finance',
      tools: [writeCapability.id],
    });
  });

  it('el mensaje siguiente recibe las escrituras concedidas en la conversación', async () => {
    const { service, inference, conversation } = setup();
    conversation.messages = [
      { role: 'user', content: 'Registra el café' },
      grantedToolMessage('finance'),
      { role: 'assistant', content: 'Puedo registrarlo cuando lo confirmes.' },
      { role: 'user', content: 'Sí, regístralo' },
    ];
    inference.complete.mockResolvedValue({
      content: 'Listo.',
      toolCalls: [],
      provider: 'Groq',
      model: 'model-1',
    });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: 'Registra el almuerzo',
    });

    const request = inference.complete.mock.calls[0][0] as {
      tools: Array<{ name: string }>;
    };
    expect(request.tools.map((tool) => tool.name)).toEqual([
      readCapability.id,
      writeCapability.id,
      'remember_user_data',
      'ask_user',
    ]);
  });

  it('una concesión guardada no reactiva las escrituras de un módulo desactivado', async () => {
    const { service, inference, capabilities, users, conversation } = setup();
    capabilities.discover.mockReturnValue([
      readCapability,
      writeCapability,
      agendaReadCapability,
      agendaWriteCapability,
    ]);
    users.findById.mockResolvedValue({
      preferences: {
        ai: {
          tone: 'concise',
          confirmBeforeActions: true,
          defaultProvider: 'groq',
        },
        regional: { weekStartsOn: 1 },
      },
      locale: 'es-DO',
      timezone: 'America/Santo_Domingo',
      userModules: [{ slug: 'agenda', isEnabled: true }],
    });
    conversation.messages = [
      grantedToolMessage('finance'),
      { role: 'user', content: 'Sigo con Finanzas' },
    ];
    inference.complete.mockResolvedValue({
      content: 'Finanzas está desactivado.',
      toolCalls: [],
      provider: 'Groq',
      model: 'model-1',
    });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: '¿Y ahora?',
    });

    const request = inference.complete.mock.calls[0][0] as {
      tools: Array<{ name: string }>;
    };
    expect(request.tools.map((tool) => tool.name)).toEqual([
      agendaReadCapability.id,
      'remember_user_data',
      REQUEST_WRITE_TOOLS_ID,
      'ask_user',
    ]);
  });

  it('una concesión guardada no salta el presupuesto de IA agotado', async () => {
    const { service, inference, budget, conversation } = setup();
    conversation.messages = [
      grantedToolMessage('finance'),
      { role: 'user', content: 'Sigo aquí' },
    ];
    budget.getUsage.mockResolvedValue({
      usedPercent: 100,
      remainingPercent: 0,
      state: AI_BUDGET_USAGE_STATE.EXHAUSTED,
      resetAt: '2026-12-09T04:00:00.000Z',
    });
    budget.canWrite.mockResolvedValue(false);
    inference.complete.mockResolvedValue({
      content: 'Hoy solo puedo consultar.',
      toolCalls: [],
      provider: 'Groq',
      model: 'model-1',
    });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: '¿Cuánto gasté?',
    });

    const request = inference.complete.mock.calls[0][0] as {
      tools: Array<{ name: string }>;
    };
    expect(request.tools.map((tool) => tool.name)).toEqual([
      readCapability.id,
      'ask_user',
    ]);
  });

  it('una escritura concedida antes sigue pendiente de confirmación', async () => {
    const { service, inference, actions, conversation } = setup();
    conversation.messages = [
      grantedToolMessage('finance'),
      { role: 'user', content: 'Registra el café' },
    ];
    actions.propose.mockResolvedValue({
      outcome: 'PENDING_CONFIRMATION',
      action: {
        id: 'action-1',
        actionType: writeCapability.id,
        originType: 'AGENT_CONVERSATION',
        targetModule: 'finance',
        policy: 'CONFIRM_REQUIRED',
        status: 'PENDING',
        payload: { month: '2026-11' },
        result: null,
        createdAt: new Date('2026-11-02T10:00:00Z'),
      },
    });
    inference.complete
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          {
            id: 'write-call-1',
            name: writeCapability.id,
            arguments: { month: '2026-11' },
          },
        ],
        provider: 'Groq',
        model: 'model-1',
      })
      .mockResolvedValueOnce({
        content: 'Queda pendiente de tu confirmación.',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
      });

    const answer = await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: 'Registra el café de 200',
    });

    expect(actions.propose).toHaveBeenCalledWith(
      expect.objectContaining({
        capability: writeCapability,
        rawArguments: { month: '2026-11' },
      }),
    );
    expect(answer.actions).toEqual([
      expect.objectContaining({
        policy: 'CONFIRM_REQUIRED',
        status: 'PENDING',
      }),
    ]);
  });

  it('dentro de Finanzas no puede cargar las escrituras de otro módulo', async () => {
    const { service, inference } = setup();
    inference.complete
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          {
            id: 'request-call-1',
            name: 'request_write_tools',
            arguments: { moduleSlug: 'agenda' },
          },
        ],
        provider: 'Groq',
        model: 'model-1',
      })
      .mockResolvedValueOnce({
        content: 'Solo puedo con Finanzas aquí.',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
      });

    const answer = await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: 'Agenda una cita',
      context: { route: '/finance' },
    });

    expect(answer.actions).toEqual([]);
    const secondRequest = inference.complete.mock.calls[1][0] as {
      tools: Array<{ name: string }>;
    };
    const second = secondRequest.tools ?? [];
    expect(second.map((definition) => definition.name)).not.toContain(
      agendaWriteCapability.id,
    );
  });

  it('no carga las escrituras de un módulo inactivo', async () => {
    const { service, inference, capabilities, store } = setup();
    capabilities.discover.mockReturnValue([
      readCapability,
      writeCapability,
      agendaReadCapability,
      agendaWriteCapability,
    ]);
    inference.complete
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          {
            id: 'request-call-1',
            name: 'request_write_tools',
            arguments: { moduleSlug: 'agenda' },
          },
        ],
        provider: 'Groq',
        model: 'model-1',
      })
      .mockResolvedValueOnce({
        content: 'Agenda está desactivada.',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
      });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: 'Agenda una cita',
    });

    expect(toolResult(store, 'request-call-1')).toEqual({
      ok: false,
      error: 'MODULE_NOT_ACTIVE',
      message: 'El módulo «agenda» no está activo en tu cuenta.',
    });
    const secondRequest = inference.complete.mock.calls[1][0] as {
      tools: Array<{ name: string }>;
    };
    const second = secondRequest.tools ?? [];
    expect(second.map((definition) => definition.name)).toEqual([
      readCapability.id,
      'remember_user_data',
      'request_write_tools',
      'ask_user',
    ]);
  });

  it('no carga las escrituras de un módulo que no existe', async () => {
    const { service, inference, store } = setup();
    inference.complete
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          {
            id: 'request-call-1',
            name: 'request_write_tools',
            arguments: { moduleSlug: 'keep-awake' },
          },
        ],
        provider: 'Groq',
        model: 'model-1',
      })
      .mockResolvedValueOnce({
        content: 'Ese módulo no existe.',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
      });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: 'Pon el café',
    });

    expect(toolResult(store, 'request-call-1')).toMatchObject({
      ok: false,
      error: 'MODULE_NOT_FOUND',
    });
  });

  it('continúa la conversación cuando una capacidad no está disponible', async () => {
    const { service, inference, capabilities } = setup();
    capabilities.execute.mockRejectedValue(
      new AiCapabilityError('CAPABILITY_UNAVAILABLE', 'private detail'),
    );
    inference.complete
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          {
            id: 'call-1',
            name: readCapability.id,
            arguments: { month: '2026-11' },
          },
        ],
        provider: 'Groq',
        model: 'model-1',
      })
      .mockResolvedValueOnce({
        content: 'Finance está desactivado. Puedo ayudarte con otra consulta.',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
      });

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: '¿Cuánto gasté?',
      }),
    ).resolves.toMatchObject({
      answer: expect.stringContaining('desactivado'),
    });
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(inference.complete).toHaveBeenCalledTimes(2);
    const lastMessage = (
      inference.complete.mock.calls[1][0] as {
        messages: Array<{ content: string }>;
      }
    ).messages.at(-1);
    expect(lastMessage?.content).toContain('CAPABILITY_UNAVAILABLE');
    expect(lastMessage?.content).not.toContain('private detail');
  });

  it('resume conversaciones largas en un campo privado separado de Knowledge', async () => {
    const { service, store, inference, conversation } = setup();
    conversation.messages = Array.from({ length: 30 }, (_, index) => ({
      role: index % 2 ? 'assistant' : 'user',
      content: `mensaje ${index}`,
    }));
    inference.complete.mockResolvedValue({
      content: 'Continuemos.',
      toolCalls: [],
      provider: 'Groq',
      model: 'model-1',
    });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: 'otra pregunta',
    });

    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(inference.summarize).toHaveBeenCalled();
    const [, summaryInference] = inference.summarize.mock.calls[0] as [
      unknown[],
      {
        userId: string;
        conversationId: string;
        callKey: string;
        task: string;
      },
    ];
    expect(summaryInference).toMatchObject({
      userId: 'user-1',
      conversationId: 'conversation-1',
      callKey: 'summary:30',
      task: 'AI_CHAT_SUMMARY',
    });
    expect(store.saveSummary).toHaveBeenCalledWith(
      'user-1',
      'conversation-1',
      'Resumen privado',
    );
  });

  it('replays a saved turn without calling the model again', async () => {
    const { service, store, inference } = setup();
    const createdAt = new Date('2026-11-19T10:00:00Z');
    store.findTurn.mockResolvedValue({
      user: {
        id: 'message-user',
        role: 'user',
        content: '¿Cuánto gasté?',
        clientMessageId: 'turn-1',
        provider: null,
        model: null,
        createdAt,
      },
      assistant: {
        id: 'message-assistant',
        role: 'assistant',
        content: 'Gastaste RD$1,250.',
        clientMessageId: 'turn-1',
        provider: 'Groq',
        model: 'model-1',
        createdAt,
      },
    });
    const events: Array<{ type: string }> = [];

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: '¿Cuánto gasté?',
        clientMessageId: 'turn-1',
        onEvent: (event) => events.push(event),
      }),
    ).resolves.toMatchObject({
      answer: 'Gastaste RD$1,250.',
      provider: 'Groq',
      model: 'model-1',
    });
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(inference.complete).not.toHaveBeenCalled();
    expect(events.map((event) => event.type)).toEqual([
      'start',
      'chunk',
      'done',
    ]);
  });

  it('devuelve las propuestas del turno al reintentar, para no perder la card', async () => {
    const { service, store, actions, conversation } = setup();
    const createdAt = new Date('2026-12-02T21:57:20Z');
    conversation.messages = [
      {
        role: 'user',
        content: '¿Cómo voy?',
        createdAt: new Date('2026-12-02T21:57:10Z'),
      },
      { role: 'assistant', content: 'Vas al 117 %.', createdAt },
    ] as never;
    store.findTurn.mockResolvedValue({
      user: {
        id: 'message-user',
        role: 'user',
        content: '¿Cómo voy?',
        clientMessageId: 'turn-1',
        provider: null,
        model: null,
        createdAt,
      },
      assistant: {
        id: 'message-assistant',
        role: 'assistant',
        content: 'Vas al 117 %.',
        clientMessageId: 'turn-1',
        provider: 'Groq',
        model: 'model-1',
        createdAt,
      },
    });
    actions.listForConversation.mockResolvedValue([
      {
        id: 'action-1',
        actionType: 'finance_budget_update_limit',
        targetModule: 'finance',
        policy: 'CONFIRM_REQUIRED',
        status: 'PENDING',
        outcome: 'PENDING_CONFIRMATION',
        payload: { budgetId: 'budget-1' },
        result: null,
        createdAt: new Date('2026-12-02T21:57:12Z'),
      },
    ]);

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: '¿Cómo voy?',
        clientMessageId: 'turn-1',
      }),
    ).resolves.toMatchObject({
      actions: [{ id: 'action-1', status: 'PENDING' }],
    });
  });

  it('retries a failed turn without appending the user message twice', async () => {
    const { service, store, inference } = setup();
    const createdAt = new Date('2026-11-19T10:00:00Z');
    store.findTurn.mockResolvedValue({
      user: {
        id: 'message-user',
        role: 'user',
        content: '¿Cuánto gasté?',
        clientMessageId: 'turn-1',
        provider: null,
        model: null,
        createdAt,
      },
      assistant: null,
    });
    inference.complete.mockResolvedValue({
      content: 'Gastaste RD$1,250.',
      toolCalls: [],
      provider: 'Groq',
      model: 'model-1',
    });

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: '¿Cuánto gasté?',
        clientMessageId: 'turn-1',
      }),
    ).resolves.toMatchObject({ answer: 'Gastaste RD$1,250.' });
    expect(store.append).not.toHaveBeenCalled();
    expect(store.appendTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: expect.arrayContaining([
          expect.objectContaining({
            message: expect.objectContaining({
              role: 'assistant',
              content: 'Gastaste RD$1,250.',
            }),
            clientMessageId: 'turn-1',
            provider: 'Groq',
            model: 'model-1',
          }),
        ]),
      }),
    );
  });

  it('rejects the same client message id with different content', async () => {
    const { service, store, inference } = setup();
    store.findTurn.mockResolvedValue({
      user: {
        id: 'message-user',
        role: 'user',
        content: 'Otro mensaje',
        clientMessageId: 'turn-1',
        provider: null,
        model: null,
        createdAt: new Date('2026-11-19T10:00:00Z'),
      },
      assistant: null,
    });

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: '¿Cuánto gasté?',
        clientMessageId: 'turn-1',
      }),
    ).rejects.toThrow('otro contenido');
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(inference.complete).not.toHaveBeenCalled();
    expect(store.append).not.toHaveBeenCalled();
    expect(store.appendTurn).not.toHaveBeenCalled();
  });

  it('streams chunks and resets when a tool call follows partial text', async () => {
    const { service, store, inference, capabilities } = setup();
    inference.stream
      .mockImplementationOnce(({ onContent }) => {
        onContent('Voy a revisar');
        return Promise.resolve({
          content: 'Voy a revisar',
          toolCalls: [
            {
              id: 'call-1',
              name: readCapability.id,
              arguments: { month: '2026-11' },
            },
          ],
          provider: 'Groq',
          model: 'model-1',
        });
      })
      .mockImplementationOnce(({ onContent }) => {
        onContent('Gastaste RD$1,250.');
        return Promise.resolve({
          content: 'Gastaste RD$1,250.',
          toolCalls: [],
          provider: 'Groq',
          model: 'model-1',
        });
      });
    const events: Array<{ type: string; content?: string }> = [];

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: '¿Cuánto gasté?',
        onEvent: (event) => events.push(event),
      }),
    ).resolves.toMatchObject({ answer: 'Gastaste RD$1,250.' });
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(inference.complete).not.toHaveBeenCalled();
    expect(events.map((event) => event.type)).toEqual([
      'start',
      'chunk',
      'status',
      'reset',
      'tool_start',
      'tool_end',
      'chunk',
      'done',
    ]);
    expect(events).toContainEqual({
      type: 'tool_start',
      callId: 'call-1',
      capabilityId: 'finance_monthly_summary',
      moduleSlug: 'finance',
      effect: 'READ',
      label: 'Consultando el resumen de noviembre…',
    });
    expect(events).toContainEqual({
      type: 'tool_end',
      callId: 'call-1',
      capabilityId: 'finance_monthly_summary',
      ok: true,
      label: 'Consulté el resumen de noviembre',
      summary: 'Resumen del mes',
    });
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(capabilities.execute).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1' }),
      readCapability.id,
      { month: '2026-11' },
    );
    expect(store.appendTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: expect.arrayContaining([
          expect.objectContaining({
            message: expect.objectContaining({
              role: 'tool',
              toolCallId: 'call-1',
            }),
          }),
        ]),
      }),
    );
  });
  it('rechaza el turno cuando el gasto diario de IA alcanzó el freno global', async () => {
    const { service, store, chatInference, inference } = setup();
    chatInference.assertCanSpend.mockRejectedValueOnce(aiDailyCostLimitError());

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: '¿Y este mes?',
      }),
    ).rejects.toMatchObject({
      response: { code: 'AI_DAILY_COST_LIMIT_REACHED' },
    });
    expect(store.append).not.toHaveBeenCalled();
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(inference.complete).not.toHaveBeenCalled();
  });

  it('numera las llamadas del turno para que el reintento no las cobre dos veces', async () => {
    const { service, inference } = setup();
    inference.complete
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          {
            id: 'call-1',
            name: readCapability.id,
            arguments: { month: '2026-11' },
          },
        ],
        provider: 'Groq',
        model: 'model-1',
      })
      .mockResolvedValueOnce({
        content: 'Listo',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
      });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: '¿Cuánto gasté?',
      clientMessageId: 'turn-1',
    });

    const contexts = inference.complete.mock.calls.map(
      ([request]) =>
        (request as { inference: { callKey: string; turnKey: string } })
          .inference,
    );
    expect(contexts.map((context) => context.callKey)).toEqual(['0', '1']);
    expect(contexts.every((context) => context.turnKey === 'turn-1')).toBe(
      true,
    );
  });

  it('con el presupuesto agotado deja solo lecturas y lo informa en el done', async () => {
    const { service, inference, budget } = setup();
    budget.getUsage.mockResolvedValue({
      usedPercent: 100,
      remainingPercent: 0,
      state: AI_BUDGET_USAGE_STATE.EXHAUSTED,
      resetAt: '2026-12-09T04:00:00.000Z',
    });
    budget.canWrite.mockResolvedValue(false);
    inference.complete.mockResolvedValue({
      content: 'Puedo consultar, pero no cambiar nada hasta mañana.',
      toolCalls: [],
      provider: 'Groq',
      model: 'model-1',
    });

    const answer = await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: '¿Cuánto gasté?',
    });

    const request = inference.complete.mock.calls[0][0] as {
      tools: Array<{ name: string; effect: 'READ' | 'WRITE' }>;
    };
    expect(request.tools.map((tool) => tool.name)).toEqual([
      readCapability.id,
      'ask_user',
    ]);
    expect(request.tools.some((tool) => tool.effect === 'WRITE')).toBe(false);
    expect(answer.usage).toMatchObject({
      usedPercent: 100,
      state: AI_BUDGET_USAGE_STATE.EXHAUSTED,
    });
  });

  it('con el presupuesto agotado no propone la escritura y explica el motivo', async () => {
    const { service, inference, budget, actions, store } = setup();
    budget.getUsage.mockResolvedValue({
      usedPercent: 100,
      remainingPercent: 0,
      state: AI_BUDGET_USAGE_STATE.EXHAUSTED,
      resetAt: '2026-12-09T04:00:00.000Z',
    });
    budget.canWrite.mockResolvedValue(false);
    inference.complete
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          {
            id: 'write-call-1',
            name: writeCapability.id,
            arguments: { month: '2026-11' },
          },
        ],
        provider: 'Groq',
        model: 'model-1',
      })
      .mockResolvedValueOnce({
        content: 'No puedo hacer cambios hasta mañana.',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
      });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: 'Haz el cambio',
      context: { route: '/finance/planning' },
    });

    expect(actions.propose).not.toHaveBeenCalled();
    expect(toolResult(store, 'write-call-1')).toMatchObject({
      ok: false,
      error: AI_BUDGET_EXHAUSTED_CODE,
    });
  });

  it('con aviso del 80 % todavía propone la escritura', async () => {
    const { service, inference, budget, actions } = setup();
    budget.getUsage.mockResolvedValue({
      usedPercent: 80,
      remainingPercent: 20,
      state: AI_BUDGET_USAGE_STATE.WARNING,
      resetAt: '2026-12-09T04:00:00.000Z',
    });
    inference.complete
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          {
            id: 'write-call-1',
            name: writeCapability.id,
            arguments: { month: '2026-11' },
          },
        ],
        provider: 'Groq',
        model: 'model-1',
      })
      .mockResolvedValueOnce({
        content: 'Te propongo el cambio.',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
      });
    actions.propose.mockResolvedValue({
      outcome: 'PENDING_CONFIRMATION',
      action: {
        id: 'action-1',
        actionType: writeCapability.id,
        targetModule: 'finance',
        policy: 'CONFIRM_REQUIRED',
        status: 'PENDING',
        payload: { month: '2026-11' },
        result: null,
        createdAt: new Date('2026-11-02T10:00:00Z'),
      },
    });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: 'Haz el cambio',
      context: { route: '/finance/planning' },
    });

    expect(actions.propose).toHaveBeenCalled();
  });
});

describe('preguntas al usuario', () => {
  const questionId = '00000000-0000-4000-8000-000000000101';
  const accountQuestion = {
    prompt: '¿Con qué cuenta registro el gasto?',
    field: 'accountId',
    kind: 'entity' as const,
    entityType: 'account' as const,
    options: [],
    allowFreeText: false,
  };
  const askCall = {
    id: 'ask-call-1',
    name: 'ask_user',
    arguments: {
      prompt: accountQuestion.prompt,
      field: 'accountId',
      kind: 'entity',
      entityType: 'account',
    },
  };

  it('pregunta por una cuenta con las opciones del usuario y cierra el turno', async () => {
    const { service, inference, capabilities, store } = setup();
    const events: AiConversationStreamEvent[] = [];
    capabilities.listEntityOptions.mockResolvedValue([
      { value: 'account-1', label: 'Efectivo' },
      { value: 'account-2', label: 'Ahorro' },
    ]);
    inference.stream.mockResolvedValue({
      content: '',
      toolCalls: [askCall],
      provider: 'Groq',
      model: 'model-1',
    });
    store.appendTurn.mockResolvedValue({ questionId });

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: 'Registra un gasto de 200',
        onEvent: (event) => events.push(event),
      }),
    ).resolves.toMatchObject({
      answer: accountQuestion.prompt,
      question: {
        id: questionId,
        ...accountQuestion,
        options: [
          { value: 'account-1', label: 'Efectivo' },
          { value: 'account-2', label: 'Ahorro' },
        ],
        status: 'PENDING',
      },
    });
    // El turno termina esperando al usuario: una sola llamada al modelo.
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(inference.stream).toHaveBeenCalledTimes(1);
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(capabilities.listEntityOptions).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1' }),
      'account',
    );
    expect(events.map((event) => event.type)).toEqual([
      'start',
      'reset',
      'chunk',
      'question',
      'done',
    ]);
    expect(events[3]).toMatchObject({
      type: 'question',
      id: questionId,
      options: [
        { value: 'account-1', label: 'Efectivo' },
        { value: 'account-2', label: 'Ahorro' },
      ],
    });
    expect(store.appendTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: expect.arrayContaining([
          expect.objectContaining({
            message: expect.objectContaining({
              role: 'tool',
              name: 'ask_user',
              toolCallId: 'ask-call-1',
            }),
            question: expect.objectContaining({
              field: 'accountId',
              kind: 'entity',
              entityType: 'account',
              options: [
                { value: 'account-1', label: 'Efectivo' },
                { value: 'account-2', label: 'Ahorro' },
              ],
            }),
          }),
        ]),
      }),
    );
  });

  it('sin opciones del usuario le devuelve el motivo al modelo y sigue el turno', async () => {
    const { service, inference, capabilities, store } = setup();
    capabilities.listEntityOptions.mockResolvedValue([]);
    inference.complete
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [askCall],
        provider: 'Groq',
        model: 'model-1',
      })
      .mockResolvedValueOnce({
        content: '¿Me dices con qué cuenta lo registro?',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
      });

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: 'Registra un gasto de 200',
      }),
    ).resolves.toMatchObject({
      answer: '¿Me dices con qué cuenta lo registro?',
    });
    expect(toolResult(store, 'ask-call-1')).toMatchObject({
      ok: false,
      error: 'QUESTION_WITHOUT_OPTIONS',
    });
  });

  it('una pregunta mal armada vuelve al modelo con el motivo', async () => {
    const { service, inference, store } = setup();
    inference.complete
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          {
            id: 'ask-call-1',
            name: 'ask_user',
            arguments: { prompt: '¿Cuenta?' },
          },
        ],
        provider: 'Groq',
        model: 'model-1',
      })
      .mockResolvedValueOnce({
        content: 'Necesito la cuenta.',
        toolCalls: [],
        provider: 'Groq',
        model: 'model-1',
      });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: 'Registra un gasto',
    });

    expect(toolResult(store, 'ask-call-1')).toMatchObject({
      ok: false,
      error: 'QUESTION_REJECTED',
      message:
        'El campo debe nombrar el dato en camelCase, por ejemplo accountId.',
    });
  });

  it('consume la respuesta de una pregunta propia y pendiente antes del turno', async () => {
    const { service, inference, store } = setup();
    const storedContent = questionToolResult({ question: accountQuestion });
    store.findQuestion.mockResolvedValue({
      id: questionId,
      content: storedContent,
      sequence: 4,
    });
    inference.complete.mockResolvedValue({
      content: 'Listo: 200 en Efectivo.',
      toolCalls: [],
      provider: 'Groq',
      model: 'model-1',
    });

    await service.sendMessage({
      userId: 'user-1',
      conversationId: 'conversation-1',
      content: 'account-1',
      answerToQuestionId: questionId,
    });

    expect(store.findQuestion).toHaveBeenCalledWith({
      userId: 'user-1',
      conversationId: 'conversation-1',
      questionId,
    });
    expect(store.countUserMessagesAfter).toHaveBeenCalledWith({
      userId: 'user-1',
      conversationId: 'conversation-1',
      sequence: 4,
    });
    expect(store.markQuestionAnswered).toHaveBeenCalledWith({
      userId: 'user-1',
      conversationId: 'conversation-1',
      questionId,
      previousContent: storedContent,
      question: accountQuestion,
      answer: 'account-1',
    });
    // La respuesta se guarda como el mensaje del usuario de este turno.
    expect(store.append).toHaveBeenCalledWith({
      userId: 'user-1',
      conversationId: 'conversation-1',
      message: { role: 'user', content: 'account-1' },
      clientMessageId: undefined,
    });
  });

  it('rechaza una pregunta ajena o inexistente sin guardar el mensaje', async () => {
    const { service, store } = setup();

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: 'account-1',
        answerToQuestionId: questionId,
      }),
    ).rejects.toThrow('La pregunta no existe en esta conversación');
    expect(store.append).not.toHaveBeenCalled();
  });

  it('rechaza una pregunta ya respondida', async () => {
    const { service, store } = setup();
    store.findQuestion.mockResolvedValue({
      id: questionId,
      content: questionToolResult({
        question: accountQuestion,
        answer: 'account-1',
      }),
      sequence: 4,
    });

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: 'account-2',
        answerToQuestionId: questionId,
      }),
    ).rejects.toThrow('Esta pregunta ya fue respondida.');
    expect(store.markQuestionAnswered).not.toHaveBeenCalled();
  });

  it('rechaza la respuesta a una pregunta que quedó atrás en el hilo', async () => {
    const { service, store } = setup();
    store.findQuestion.mockResolvedValue({
      id: questionId,
      content: questionToolResult({ question: accountQuestion }),
      sequence: 4,
    });
    store.countUserMessagesAfter.mockResolvedValue(1);

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: 'account-1',
        answerToQuestionId: questionId,
      }),
    ).rejects.toThrow(
      'La pregunta ya no está vigente: escribe el dato en un mensaje nuevo.',
    );
    expect(store.markQuestionAnswered).not.toHaveBeenCalled();
  });

  it('rechaza una respuesta que no es una de las opciones', async () => {
    const { service, store } = setup();
    store.findQuestion.mockResolvedValue({
      id: questionId,
      content: questionToolResult({
        question: {
          ...accountQuestion,
          options: [{ value: 'account-1', label: 'Efectivo' }],
        },
      }),
      sequence: 4,
    });

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: 'cuenta-inventada',
        answerToQuestionId: questionId,
      }),
    ).rejects.toThrow('La respuesta no es una de las opciones de la pregunta.');
    expect(store.markQuestionAnswered).not.toHaveBeenCalled();
  });

  it('rechaza la respuesta si otra se adelantó y la pregunta ya cambió', async () => {
    const { service, store } = setup();
    store.findQuestion.mockResolvedValue({
      id: questionId,
      content: questionToolResult({ question: accountQuestion }),
      sequence: 4,
    });
    store.markQuestionAnswered.mockResolvedValue(false);

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: 'account-1',
        answerToQuestionId: questionId,
      }),
    ).rejects.toThrow('Esta pregunta ya fue respondida.');
  });

  it('el reintento devuelve la pregunta guardada del turno', async () => {
    const { service, store, conversation } = setup();
    const createdAt = new Date('2026-12-09T10:00:00Z');
    conversation.messages = [
      {
        id: 'message-question',
        role: 'tool',
        content: questionToolResult({
          question: {
            ...accountQuestion,
            options: [{ value: 'account-1', label: 'Efectivo' }],
          },
        }),
        createdAt: new Date('2026-12-09T09:59:59Z'),
      },
      {
        id: 'message-answer',
        role: 'assistant',
        content: accountQuestion.prompt,
        createdAt,
      },
    ] as never;
    store.findTurn.mockResolvedValue({
      user: {
        id: 'message-user',
        role: 'user',
        content: 'Registra un gasto de 200',
        clientMessageId: 'turn-1',
        provider: null,
        model: null,
        createdAt,
      },
      assistant: {
        id: 'message-answer',
        role: 'assistant',
        content: accountQuestion.prompt,
        clientMessageId: 'turn-1',
        provider: 'Groq',
        model: 'model-1',
        createdAt,
      },
    });
    const events: AiConversationStreamEvent[] = [];

    await expect(
      service.sendMessage({
        userId: 'user-1',
        conversationId: 'conversation-1',
        content: 'Registra un gasto de 200',
        clientMessageId: 'turn-1',
        onEvent: (event) => events.push(event),
      }),
    ).resolves.toMatchObject({
      question: {
        id: 'message-question',
        status: 'PENDING',
        options: [{ value: 'account-1', label: 'Efectivo' }],
      },
    });
    expect(events.map((event) => event.type)).toEqual([
      'start',
      'chunk',
      'question',
      'done',
    ]);
  });
});
