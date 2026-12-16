import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  AI_CONVERSATION_INFERENCE,
  AI_CONVERSATION_INFERENCE_TASK,
  AI_CAPABILITY_REGISTRY,
  AiCapabilityError,
  type AiConversationInferenceContext,
  type AiConversationInferencePort,
  type AiConversationMessage,
  type AiToolSpec,
  type AiCapabilityDescriptor,
  type AiCapabilityRegistryPort,
  type AiChoiceOption,
  type AiExecutionContext,
  type AiToolCall,
  type JsonObject,
} from '@personal-os/contracts';
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@personal-os/database';
import { parseUserPreferences, UsersService } from '@personal-os/users';
import type { AiInvocationContext } from '@personal-os/core';
import {
  aiInvocationContextKey,
  readInvocationContext,
} from './ai-invocation-context-key';
import { AiContextAssembler } from './ai-context-assembler';
import { groupByAssistantMessage } from './ai-conversation-attachments';
import { questionsByAssistantMessage } from './ai-conversation-questions';
import {
  AiConversationStore,
  type AppendedMessage,
  type StoredTurnMessage,
} from './ai-conversation.store';
import {
  AI_QUESTION_KIND,
  AI_QUESTION_STATUS,
  AI_QUESTION_TOOL,
  AI_QUESTION_TOOL_ID,
  QUESTION_ANSWER_REJECTION,
  QUESTION_TOOL_ERROR,
  entityOptionsEmptyMessage,
  questionAnswerRejection,
  questionErrorToolResult,
  questionToolResult,
  readQuestionPayload,
  readQuestionToolResult,
  type AiQuestionPayload,
  type AiQuestionView,
  type QuestionAnswerRejection,
} from './ai-question-rules';
import { AiQuestionUnavailableError } from './ai-conversation-stream';
import {
  AiActionsService,
  type AiActionModel,
  type AiActionResult,
} from '../../actions/application/ai-actions.service';
import {
  AI_ACTION_ORIGIN_TYPE,
  actionOrigin,
  type AiActionOrigin,
} from '../../actions/application/ai-action-origin';
import type { AiActionEmailSource } from '../../actions/application/ai-action-source';
import {
  toolCallLabel,
  toolStartLabel,
  toolSummary,
} from '../../capabilities/ai-tool-labels';
import {
  grantedWriteModuleSlugs,
  REQUEST_WRITE_TOOLS_ID,
} from '../../capabilities/ai-write-tool-grants';
import { AiBudgetService } from './ai-budget.service';
import {
  AI_BUDGET_EXHAUSTED_CODE,
  AI_BUDGET_EXHAUSTED_MESSAGE,
  AI_BUDGET_USAGE_STATE,
  type AiBudgetUsage,
} from './ai-budget';
import { AiChatInferenceService } from '../../inference/application/ai-chat-inference.service';
import { AiMemoriesService } from '../../memories/ai-memories.service';
import {
  memoryContentError,
  memoryContextLines,
  memoryModuleFromRoute,
} from '../../memories/ai-memory-rules';
import {
  resolveToolScope,
  resolveWriteToolsRequest,
  type AiToolScope,
} from '../../capabilities/ai-tool-scope';

const MAX_TOOL_ROUNDS = 4;
const SUMMARY_AFTER_MESSAGES = 24;
const SUMMARY_RECENT_MESSAGES = 12;
const EMPTY_ANSWER =
  'No pude completar una respuesta con los datos disponibles. Inténtalo de nuevo.';
const TOOL_STATUS = 'Consultando tus datos…';

/** Herramienta incorporada: el agente propone un dato y el usuario lo confirma. */
export const MEMORY_TOOL_ID = 'remember_user_data';
const MEMORY_TOOL: AiToolSpec = {
  name: MEMORY_TOOL_ID,
  description:
    'Propone un dato corto del usuario para recordarlo entre conversaciones. Queda pendiente hasta que él lo confirme en Ajustes.',
  parameters: {
    type: 'object',
    properties: {
      content: {
        type: 'string',
        description: 'El dato, en una frase corta y sin datos sensibles.',
      },
    },
    required: ['content'],
  },
  moduleSlug: 'intelligence',
  effect: 'WRITE',
  actionPolicy: 'CONFIRM_REQUIRED',
};

/**
 * Herramienta incorporada del chat general: el agente pide las escrituras de un
 * módulo activo y las recibe en la siguiente iteración del turno. La concesión
 * sigue cargada el resto de la conversación.
 */
const REQUEST_WRITE_TOOLS_TOOL: AiToolSpec = {
  name: REQUEST_WRITE_TOOLS_ID,
  description:
    'Carga las acciones de escritura de un módulo activo del usuario. Úsala solo cuando necesites cambiar datos y la acción no esté en la lista; la concesión sigue cargada el resto de la conversación.',
  parameters: {
    type: 'object',
    properties: {
      moduleSlug: {
        type: 'string',
        description:
          'Slug del módulo activo cuyas escrituras hacen falta, por ejemplo «finance».',
      },
    },
    required: ['moduleSlug'],
  },
  moduleSlug: 'intelligence',
  effect: 'READ',
};

/**
 * Herramientas del turno: el alcance vigente y las escrituras concedidas en la
 * conversación antes de este turno o durante él.
 */
type TurnTools = {
  capabilities: readonly AiCapabilityDescriptor[];
  viewModuleSlug: string | null;
  enabledModuleSlugs: readonly string[] | null;
  scope: AiToolScope;
  writeModuleSlugs: string[];
  /** El presupuesto del turno permite proponer y ejecutar escrituras. */
  writesAllowed: boolean;
};

/** Lo que arma el mensaje de sistema del turno, sin las herramientas. */
type TurnContextInput = Omit<
  Parameters<AiContextAssembler['assemble']>[0],
  'descriptors'
>;

/** Clave del conjunto de herramientas, para saber si el alcance cambió. */
function toolScopeKey(scope: AiToolScope): string {
  return scope.descriptors.map((descriptor) => descriptor.id).join('|');
}

export type MemoryProposalView = { id: string; content: string };

type InvocationContextInput = AiInvocationContext;

export type AiConversationActionView = {
  id: string;
  actionType: string;
  origin: AiActionOrigin;
  source: AiActionEmailSource | null;
  targetModule: string;
  policy: string;
  status: string;
  payload: unknown;
  result: unknown;
  outcome: string;
  createdAt: Date;
};

export type AiConversationAnswer = {
  conversationId: string;
  answer: string;
  provider: string;
  model: string;
  usage: AiBudgetUsage;
  actions: AiConversationActionView[];
  memoryProposal?: MemoryProposalView;
  /** El turno que termina preguntando: el cliente espera la respuesta. */
  question?: AiQuestionView;
};

export type AiConversationStreamEvent =
  | { type: 'start'; conversationId: string }
  | { type: 'status'; message: string }
  | {
      type: 'tool_start';
      callId: string;
      capabilityId: string;
      moduleSlug?: string;
      effect?: AiCapabilityDescriptor['effect'];
      label: string;
    }
  | {
      type: 'tool_end';
      callId: string;
      capabilityId: string;
      ok: boolean;
      label: string;
      summary: string;
      actionId?: string;
    }
  | { type: 'chunk'; content: string }
  | { type: 'reset' }
  | ({ type: 'question' } & AiQuestionView)
  | ({ type: 'done' } & AiConversationAnswer)
  | { type: 'error'; message: string; code?: string };

export type SendMessageInput = {
  userId: string;
  conversationId: string;
  content: string;
  context?: InvocationContextInput;
  clientMessageId?: string;
  /** Pregunta del turno anterior a la que este mensaje responde. */
  answerToQuestionId?: string;
  onEvent?: (event: AiConversationStreamEvent) => void;
  signal?: AbortSignal;
};

type GenerateTurnInput = {
  userId: string;
  conversationId: string;
  context: unknown;
  entity: JsonObject | null;
  history: readonly AiConversationMessage[];
  summary: string | null;
  clientMessageId?: string;
  onEvent?: (event: AiConversationStreamEvent) => void;
  signal?: AbortSignal;
};

type ResolvedInvocationContext = {
  context: InvocationContextInput;
  entity: JsonObject | null;
};

/** Mensaje del historial ya guardado: alcanza rol y fecha para ubicar el turno. */
type TimedHistoryMessage = { role: string; createdAt: Date };

/** Un mensaje del historial con lo que necesita agrupar pregunta y acciones. */
type ReplayableHistoryMessage = TimedHistoryMessage & {
  id: string;
  content: string;
};

/** Motivo del rechazo con la respuesta HTTP que le corresponde. */
function questionAnswerException(
  rejection: QuestionAnswerRejection,
): HttpException {
  return rejection.code === QUESTION_ANSWER_REJECTION.NOT_AN_OPTION
    ? new BadRequestException(rejection.message)
    : new AiQuestionUnavailableError(rejection.message);
}

/** El resultado de una herramienta, tal como lo ve el modelo. */
function toolReply({
  call,
  content,
}: {
  call: AiToolCall;
  content: string;
}): AiConversationMessage {
  return {
    role: 'tool',
    toolCallId: call.id,
    name: call.name,
    content,
  };
}

type RequestCompletionInput = {
  messages: readonly AiConversationMessage[];
  definitions?: readonly AiToolSpec[];
  preferredProvider?: string | null;
  inference?: AiConversationInferenceContext;
  onEvent?: (event: AiConversationStreamEvent) => void;
  signal?: AbortSignal;
};

/** Lo que los ajustes del dueño aportan al turno. */
type TurnProfile = {
  tone: string | null;
  defaultProvider: string | null;
  defaults: JsonObject | null;
  /** Módulos activos del usuario; null si no se pudo leer el perfil. */
  enabledModuleSlugs: readonly string[] | null;
};

@Injectable()
export class AiOrchestrator {
  constructor(
    private readonly conversations: AiConversationStore,
    private readonly contextAssembler: AiContextAssembler,
    @Inject(AI_CONVERSATION_INFERENCE)
    private readonly inference: AiConversationInferencePort,
    @Inject(AI_CAPABILITY_REGISTRY)
    private readonly capabilities: AiCapabilityRegistryPort,
    private readonly actions: AiActionsService,
    private readonly budget: AiBudgetService,
    private readonly chatInference: AiChatInferenceService,
    private readonly memories: AiMemoriesService,
    @Optional()
    private readonly users?: UsersService,
  ) {}

  /**
   * Ajustes de IA del dueño, sus valores por defecto y sus módulos activos.
   * Sin la API pública de usuarios a mano se usa el tono equilibrado, el
   * proveedor del pool y el alcance anterior de herramientas.
   */
  private async turnProfile(userId: string): Promise<TurnProfile> {
    if (!this.users) {
      return {
        tone: null,
        defaultProvider: null,
        defaults: null,
        enabledModuleSlugs: null,
      };
    }
    const profile = await this.users.findById(userId);
    const preferences = parseUserPreferences(profile.preferences, {
      locale: profile.locale,
      timezone: profile.timezone,
    });
    return {
      tone: preferences.ai.tone,
      defaultProvider: preferences.ai.defaultProvider,
      defaults: {
        locale: profile.locale,
        timezone: profile.timezone,
        weekStartsOn: preferences.regional.weekStartsOn,
      },
      enabledModuleSlugs: profile.userModules
        .filter((userModule) => userModule.isEnabled)
        .map((userModule) => userModule.slug),
    };
  }

  async createConversation(userId: string, context?: InvocationContextInput) {
    const resolved = await this.resolveIncomingContext(userId, context);
    return this.conversations.create(
      userId,
      resolved?.context as Prisma.InputJsonValue | undefined,
      resolved ? aiInvocationContextKey(resolved.context) : undefined,
    );
  }

  async sendMessage({
    userId,
    conversationId,
    content,
    context,
    clientMessageId,
    answerToQuestionId,
    onEvent,
    signal,
  }: SendMessageInput): Promise<AiConversationAnswer> {
    const initial = await this.conversations.findOwned(userId, conversationId);
    const previousTurn = clientMessageId
      ? await this.conversations.findTurn({
          userId,
          conversationId,
          clientMessageId,
        })
      : { user: null, assistant: null };

    if (previousTurn.user && previousTurn.user.content !== content) {
      throw new ConflictException(
        'El clientMessageId ya se usó con otro contenido',
      );
    }
    if (previousTurn.assistant) {
      return this.replayAnswer({
        userId,
        conversationId,
        assistant: previousTurn.assistant,
        history: initial.messages,
        onEvent,
      });
    }

    // El freno global de gasto corre antes de guardar el mensaje: un día sin
    // presupuesto no consume el turno ni llama al modelo.
    await this.chatInference.assertCanSpend();

    const resolvedContext = previousTurn.user
      ? null
      : await this.resolveIncomingContext(userId, context);
    // La conversación conserva la vista con la que nació: un mensaje desde otra
    // vista no la re-clasifica ni muda su clave de «última conversación».
    const storedContext = readInvocationContext(initial.invocationContext);
    const contextForTurn = storedContext ?? resolvedContext?.context;
    const entity = storedContext
      ? await this.resolveEntitySnapshot(userId, storedContext.entityRef)
      : (resolvedContext?.entity ?? null);
    // La pregunta se consume antes de abrir el stream y de guardar el mensaje:
    // un rechazo queda como error HTTP y no deja nada a medias.
    if (!previousTurn.user && answerToQuestionId) {
      await this.acceptQuestionAnswer({
        userId,
        conversationId,
        questionId: answerToQuestionId,
        answer: content,
      });
    }
    onEvent?.({ type: 'start', conversationId });
    const hadUserMessages = initial.messages.some(
      (message) => message.role === 'user',
    );
    if (!previousTurn.user) {
      if (resolvedContext && !storedContext) {
        await this.conversations.setInvocationContext(
          userId,
          conversationId,
          resolvedContext.context as Prisma.InputJsonValue,
          aiInvocationContextKey(resolvedContext.context),
        );
      }
      await this.conversations.append({
        userId,
        conversationId,
        message: { role: 'user', content },
        clientMessageId,
      });
      if (!hadUserMessages) {
        await this.conversations.setTitleFromFirstMessage(
          userId,
          conversationId,
          content,
        );
      }
    }

    const conversation = await this.conversations.findOwned(
      userId,
      conversationId,
    );
    await this.refreshSummary({
      userId,
      conversationId,
      clientMessageId,
      currentSummary: conversation.summary,
      history: conversation.messages,
    });
    const latest = await this.conversations.findOwned(userId, conversationId);
    const answer = await this.generateTurn({
      userId,
      conversationId,
      context: contextForTurn,
      entity,
      history: latest.messages,
      summary: latest.summary,
      clientMessageId,
      onEvent,
      signal,
    });
    onEvent?.({ type: 'done', ...answer });
    return answer;
  }

  private async replayAnswer({
    userId,
    conversationId,
    assistant,
    history,
    onEvent,
  }: {
    userId: string;
    conversationId: string;
    assistant: StoredTurnMessage;
    history: readonly ReplayableHistoryMessage[];
    onEvent?: (event: AiConversationStreamEvent) => void;
  }): Promise<AiConversationAnswer> {
    const actions = await this.replayedTurnActions({
      userId,
      conversationId,
      assistantCreatedAt: assistant.createdAt,
      history,
    });
    const question = this.replayedQuestion({
      history,
      assistantCreatedAt: assistant.createdAt,
    });
    const answer: AiConversationAnswer = {
      conversationId,
      answer: assistant.content,
      provider: assistant.provider ?? 'saved',
      model: assistant.model ?? 'saved',
      usage: await this.budget.getUsage({ userId }),
      actions,
      ...(question ? { question } : {}),
    };
    onEvent?.({ type: 'start', conversationId });
    onEvent?.({ type: 'chunk', content: answer.answer });
    if (question) {
      onEvent?.({ type: 'question', ...question });
    }
    onEvent?.({ type: 'done', ...answer });
    return answer;
  }

  /** El reintento devuelve la pregunta del turno para que la card no se pierda. */
  private replayedQuestion({
    history,
    assistantCreatedAt,
  }: {
    history: readonly ReplayableHistoryMessage[];
    assistantCreatedAt: Date;
  }): AiQuestionView | undefined {
    const groups = questionsByAssistantMessage(history);
    const index = history.findIndex(
      (message) =>
        message.role === 'assistant' &&
        message.createdAt.getTime() === assistantCreatedAt.getTime(),
    );
    return index === -1 ? undefined : (groups[index] ?? undefined);
  }

  /** El reintento devuelve también las propuestas del turno, para no perder la card. */
  private async replayedTurnActions({
    userId,
    conversationId,
    assistantCreatedAt,
    history,
  }: {
    userId: string;
    conversationId: string;
    assistantCreatedAt: Date;
    history: readonly TimedHistoryMessage[];
  }): Promise<AiConversationActionView[]> {
    const actions = await this.actions.listForConversation(
      userId,
      conversationId,
    );
    if (!actions.length) {
      return [];
    }
    const groups = groupByAssistantMessage({
      messages: history,
      items: actions,
    });
    const index = history.findIndex(
      (message) =>
        message.role === 'assistant' &&
        message.createdAt.getTime() === assistantCreatedAt.getTime(),
    );
    return index === -1 ? [] : [...(groups[index] ?? [])];
  }

  private async generateTurn({
    userId,
    conversationId,
    context,
    entity,
    history,
    summary,
    clientMessageId,
    onEvent,
    signal,
  }: GenerateTurnInput): Promise<AiConversationAnswer> {
    const ctx: AiExecutionContext = {
      userId,
      invocationId: randomUUID(),
      correlationId: conversationId,
    };
    const turnKey = clientMessageId ?? ctx.invocationId;
    let callIndex = 0;
    const nextChatInferenceContext = (): AiConversationInferenceContext => ({
      userId,
      conversationId,
      turnKey,
      callKey: String(callIndex++),
      task: AI_CONVERSATION_INFERENCE_TASK.CHAT,
    });
    const moduleSlug = memoryModuleFromRoute(
      readInvocationContext(context)?.route,
    );
    const memoryViews = await this.memories.contextFor({ userId, moduleSlug });
    const profile = await this.turnProfile(userId);
    const initialUsage = await this.budget.getUsage({ userId });
    const writesAllowed =
      initialUsage.state !== AI_BUDGET_USAGE_STATE.EXHAUSTED;
    const capabilities = this.availableCapabilities();
    const conversationWriteModuleSlugs = grantedWriteModuleSlugs(history);
    const tools: TurnTools = {
      capabilities,
      viewModuleSlug: moduleSlug,
      enabledModuleSlugs: profile.enabledModuleSlugs,
      writeModuleSlugs: conversationWriteModuleSlugs,
      writesAllowed,
      scope: resolveToolScope({
        capabilities,
        viewModuleSlug: moduleSlug,
        enabledModuleSlugs: profile.enabledModuleSlugs,
        writeModuleSlugs: conversationWriteModuleSlugs,
        writesAllowed,
      }),
    };
    const assembleInput: TurnContextInput = {
      ctx,
      history,
      memories: memoryContextLines(memoryViews.map((memory) => memory.content)),
      summary,
      invocationContext: context,
      entity,
      tone: profile.tone,
      userDefaults: profile.defaults,
      budgetExhausted: !writesAllowed,
    };
    const messages = await this.contextAssembler.assemble({
      ...assembleInput,
      descriptors: tools.scope.descriptors,
    });
    const proposedActions: AiActionResult[] = [];
    const memoryProposals: MemoryProposalView[] = [];
    const pendingEntries: AppendedMessage[] = [];
    let question: AiQuestionPayload | null = null;
    let completion = await this.requestCompletion({
      messages,
      definitions: this.buildDefinitions(tools.scope, tools.writesAllowed),
      preferredProvider: profile.defaultProvider,
      inference: nextChatInferenceContext(),
      onEvent,
      signal,
    });

    for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
      if (!completion.toolCalls.length) {
        break;
      }
      // Una ronda que pregunta espera al usuario: sin estado de «consultando»
      // ni reset que borre la pregunta recién mostrada.
      const asksQuestion = completion.toolCalls.some(
        (call) => call.name === AI_QUESTION_TOOL_ID,
      );
      if (!asksQuestion) {
        onEvent?.({ type: 'status', message: TOOL_STATUS });
        onEvent?.({ type: 'reset' });
      }
      const assistantToolCall: AiConversationMessage = {
        role: 'assistant',
        content: completion.content,
        toolCalls: completion.toolCalls,
      };
      messages.push(assistantToolCall);
      pendingEntries.push({ message: assistantToolCall });

      for (const call of completion.toolCalls) {
        const executed = await this.executeTool({
          ctx,
          tools,
          proposedActions,
          memoryProposals,
          moduleSlug,
          call,
          model: {
            provider: completion.provider,
            model: completion.model,
          },
          onEvent,
        });
        messages.push(executed.message);
        pendingEntries.push({
          message: executed.message,
          ...(executed.question ? { question: executed.question } : {}),
        });
        question = executed.question ?? question;
      }
      if (question) {
        break;
      }
      await this.refreshTurnScope({
        tools,
        messages,
        contextInput: assembleInput,
      });
      completion = await this.requestCompletion({
        messages,
        definitions:
          round + 1 < MAX_TOOL_ROUNDS
            ? this.buildDefinitions(tools.scope, tools.writesAllowed)
            : undefined,
        preferredProvider: profile.defaultProvider,
        inference: nextChatInferenceContext(),
        onEvent,
        signal,
      });
    }

    const answerText = question
      ? question.prompt
      : completion.content.trim() || EMPTY_ANSWER;
    if (!question && !completion.content.trim()) {
      onEvent?.({ type: 'chunk', content: answerText });
    }
    const { questionId } = await this.conversations.appendTurn({
      userId,
      conversationId,
      messages: [
        ...pendingEntries,
        {
          message: { role: 'assistant', content: answerText },
          clientMessageId,
          provider: completion.provider,
          model: completion.model,
        },
      ],
    });
    const askedQuestion: AiQuestionView | undefined =
      question && questionId
        ? { id: questionId, ...question, status: AI_QUESTION_STATUS.PENDING }
        : undefined;
    if (askedQuestion) {
      // El mensaje visible del turno es la pregunta, no el texto parcial.
      onEvent?.({ type: 'reset' });
      onEvent?.({ type: 'chunk', content: answerText });
      onEvent?.({ type: 'question', ...askedQuestion });
    }
    await this.memories.markUsed(
      userId,
      memoryViews.map((memory) => memory.id),
    );
    const actionSources = await this.actions.sourcesForActions(
      userId,
      proposedActions.map(({ action }) => action),
    );
    return {
      conversationId,
      answer: answerText,
      provider: completion.provider,
      model: completion.model,
      usage: await this.budget.getUsage({ userId }),
      ...(askedQuestion ? { question: askedQuestion } : {}),
      ...(memoryProposals[0] ? { memoryProposal: memoryProposals[0] } : {}),
      actions: proposedActions.map(({ outcome, action }) => ({
        id: action.id,
        actionType: action.actionType,
        origin: actionOrigin(action.originType),
        source: actionSources.get(action.id) ?? null,
        targetModule: action.targetModule,
        policy: action.policy,
        status: action.status,
        payload: action.payload,
        preview: action.preview,
        result: action.result,
        outcome,
        createdAt: action.createdAt,
      })),
    };
  }

  /**
   * Vuelve a calcular el alcance con las escrituras ya cargadas en el turno.
   * Cuando entra un módulo nuevo, rearma el mensaje de sistema —que `assemble`
   * devuelve primero— para que el modelo vea también el contexto de ese módulo.
   */
  private async refreshTurnScope({
    tools,
    messages,
    contextInput,
  }: {
    tools: TurnTools;
    messages: AiConversationMessage[];
    contextInput: TurnContextInput;
  }): Promise<void> {
    const previousKey = toolScopeKey(tools.scope);
    tools.scope = resolveToolScope({
      capabilities: tools.capabilities,
      viewModuleSlug: tools.viewModuleSlug,
      enabledModuleSlugs: tools.enabledModuleSlugs,
      writeModuleSlugs: tools.writeModuleSlugs,
      writesAllowed: tools.writesAllowed,
    });
    if (toolScopeKey(tools.scope) === previousKey) {
      return;
    }
    const [systemMessage] = await this.contextAssembler.assemble({
      ...contextInput,
      descriptors: tools.scope.descriptors,
    });
    messages[0] = systemMessage;
  }

  private async executeTool({
    ctx,
    tools,
    proposedActions,
    memoryProposals,
    moduleSlug,
    call,
    model,
    onEvent,
  }: {
    ctx: AiExecutionContext;
    tools: TurnTools;
    proposedActions: AiActionResult[];
    memoryProposals: MemoryProposalView[];
    moduleSlug: string | null;
    call: AiToolCall;
    model: AiActionModel;
    onEvent?: (event: AiConversationStreamEvent) => void;
  }): Promise<{
    message: AiConversationMessage;
    question?: AiQuestionPayload;
  }> {
    // Preguntar no consulta datos: no emite línea de herramienta, solo la pregunta.
    if (call.name === AI_QUESTION_TOOL_ID) {
      return this.askQuestion({ ctx, call });
    }
    const descriptor = tools.scope.descriptors.find(
      (item) => item.id === call.name,
    );
    onEvent?.({
      type: 'tool_start',
      callId: call.id,
      capabilityId: call.name,
      ...(descriptor
        ? { moduleSlug: descriptor.moduleSlug, effect: descriptor.effect }
        : {}),
      label: toolStartLabel({
        capabilityId: call.name,
        arguments: call.arguments,
      }),
    });
    const outcome = await this.executeToolCall({
      ctx,
      tools,
      descriptor,
      proposedActions,
      memoryProposals,
      moduleSlug,
      call,
      model,
    });
    onEvent?.({
      type: 'tool_end',
      callId: call.id,
      capabilityId: call.name,
      ok: outcome.ok,
      label: toolCallLabel({
        capabilityId: call.name,
        arguments: call.arguments,
        ok: outcome.ok,
      }),
      summary: toolSummary({
        capabilityId: call.name,
        arguments: call.arguments,
      }),
      ...(outcome.actionId ? { actionId: outcome.actionId } : {}),
    });
    return {
      message: toolReply({ call, content: outcome.content }),
    };
  }

  /**
   * Arma la pregunta del turno. Las opciones de una entidad salen de los datos
   * del usuario, nunca de lo que escriba el modelo; el turno termina esperando.
   */
  private async askQuestion({
    ctx,
    call,
  }: {
    ctx: AiExecutionContext;
    call: AiToolCall;
  }): Promise<{
    message: AiConversationMessage;
    question?: AiQuestionPayload;
  }> {
    const parsed = readQuestionPayload(call.arguments);
    if ('error' in parsed) {
      return this.rejectedQuestion({
        call,
        code: QUESTION_TOOL_ERROR.REJECTED,
        message: parsed.error,
      });
    }
    const options = await this.questionOptions({
      ctx,
      question: parsed.question,
    });
    if ('error' in options) {
      return this.rejectedQuestion({
        call,
        code: QUESTION_TOOL_ERROR.WITHOUT_OPTIONS,
        message: options.error,
      });
    }
    const question = { ...parsed.question, options };
    return {
      message: toolReply({ call, content: questionToolResult({ question }) }),
      question,
    };
  }

  private rejectedQuestion({
    call,
    code,
    message,
  }: {
    call: AiToolCall;
    code: string;
    message: string;
  }): { message: AiConversationMessage } {
    return {
      message: toolReply({
        call,
        content: questionErrorToolResult({ code, message }),
      }),
    };
  }

  /** Las opciones de la pregunta; las de una entidad son del propio usuario. */
  private async questionOptions({
    ctx,
    question,
  }: {
    ctx: AiExecutionContext;
    question: AiQuestionPayload;
  }): Promise<readonly AiChoiceOption[] | { error: string }> {
    if (question.kind !== AI_QUESTION_KIND.ENTITY || !question.entityType) {
      return question.options;
    }
    const options = await this.capabilities.listEntityOptions(
      ctx,
      question.entityType,
    );
    if (!options?.length) {
      return { error: entityOptionsEmptyMessage(question.entityType) };
    }
    return options;
  }

  /**
   * Consume la respuesta de una pregunta del turno anterior. Una pregunta
   * respondida, de otra conversación, de otro dueño o que quedó atrás en el hilo
   * se rechaza con un motivo claro y no guarda nada.
   */
  private async acceptQuestionAnswer({
    userId,
    conversationId,
    questionId,
    answer,
  }: {
    userId: string;
    conversationId: string;
    questionId: string;
    answer: string;
  }): Promise<void> {
    const row = await this.conversations.findQuestion({
      userId,
      conversationId,
      questionId,
    });
    const stored = row ? readQuestionToolResult(row.content) : null;
    if (!row || !stored) {
      throw new NotFoundException('La pregunta no existe en esta conversación');
    }
    const laterMessages = await this.conversations.countUserMessagesAfter({
      userId,
      conversationId,
      sequence: row.sequence,
    });
    const rejection = questionAnswerRejection({
      question: stored.question,
      status: stored.status,
      answer,
      hasLaterUserMessage: laterMessages > 0,
    });
    if (rejection) {
      throw questionAnswerException(rejection);
    }
    const marked = await this.conversations.markQuestionAnswered({
      userId,
      conversationId,
      questionId,
      previousContent: row.content,
      question: stored.question,
      answer,
    });
    if (!marked) {
      throw new AiQuestionUnavailableError('Esta pregunta ya fue respondida.');
    }
  }

  /** Ejecuta una llamada y devuelve lo que ve el modelo, sin publicar eventos. */
  private async executeToolCall({
    ctx,
    tools,
    descriptor,
    proposedActions,
    memoryProposals,
    moduleSlug,
    call,
    model,
  }: {
    ctx: AiExecutionContext;
    tools: TurnTools;
    descriptor: AiCapabilityDescriptor | undefined;
    proposedActions: AiActionResult[];
    memoryProposals: MemoryProposalView[];
    moduleSlug: string | null;
    call: AiToolCall;
    model: AiActionModel;
  }): Promise<{ content: string; ok: boolean; actionId?: string }> {
    const blockedWrite = await this.blockedWriteResult({
      userId: ctx.userId,
      tools,
      descriptor,
      call,
    });
    if (blockedWrite) {
      return blockedWrite;
    }
    if (call.name === MEMORY_TOOL_ID) {
      return this.proposeMemory({
        ctx,
        memoryProposals,
        moduleSlug,
        call,
      });
    }
    if (
      call.name === REQUEST_WRITE_TOOLS_ID &&
      tools.scope.canRequestWriteTools
    ) {
      return this.loadWriteTools({
        tools,
        requestedModuleSlug: call.arguments.moduleSlug,
      });
    }
    // Fuera del chat general la herramienta no está en la lista: cae como
    // capacidad desconocida y no puede cargar otro módulo.
    if (!descriptor) {
      return {
        content: JSON.stringify({ ok: false, error: 'CAPABILITY_NOT_FOUND' }),
        ok: false,
      };
    }
    if (descriptor.effect === 'WRITE') {
      try {
        const proposal = {
          ctx,
          capability: descriptor,
          rawArguments: call.arguments,
          origin: {
            type: AI_ACTION_ORIGIN_TYPE.CONVERSATION,
            reference: `${ctx.correlationId}:${ctx.invocationId}:${call.id}`,
            conversationId: ctx.correlationId,
          },
          model,
        };
        const actionResults =
          typeof this.actions.proposeAll === 'function'
            ? await this.actions.proposeAll(proposal)
            : [await this.actions.propose(proposal)];
        proposedActions.push(...actionResults);
        const action = actionResults[0];
        if (!action) {
          return {
            content: JSON.stringify({
              ok: false,
              error: 'ACTION_POLICY_FAILED',
            }),
            ok: false,
          };
        }
        const ok = !['FORBIDDEN', 'FAILED'].includes(action.outcome);
        return {
          content: JSON.stringify({
            ok,
            outcome: action.outcome,
            action: {
              id: action.action.id,
              policy: action.action.policy,
              status: action.action.status,
            },
            ...(action.action.preview
              ? { preview: action.action.preview }
              : {}),
            result: action.action.result,
          }),
          ok,
          actionId: action.action.id,
        };
      } catch (error) {
        const code =
          error instanceof AiCapabilityError
            ? error.code
            : 'ACTION_POLICY_FAILED';
        return {
          content: JSON.stringify({ ok: false, error: code }),
          ok: false,
        };
      }
    }
    try {
      const result = await this.capabilities.execute(
        ctx,
        descriptor.id,
        call.arguments,
      );
      return { content: JSON.stringify({ ok: true, data: result }), ok: true };
    } catch (error) {
      const code =
        error instanceof AiCapabilityError
          ? error.code
          : 'CAPABILITY_EXECUTION_FAILED';
      return { content: JSON.stringify({ ok: false, error: code }), ok: false };
    }
  }

  /**
   * Si la llamada es una escritura y el presupuesto la frena, devuelve la
   * negativa que ve el modelo; null deja seguir el resto del turno.
   */
  private async blockedWriteResult({
    userId,
    tools,
    descriptor,
    call,
  }: {
    userId: string;
    tools: TurnTools;
    descriptor: AiCapabilityDescriptor | undefined;
    call: AiToolCall;
  }): Promise<{ content: string; ok: boolean } | null> {
    if (!this.isWriteCall({ tools, descriptor, call })) {
      return null;
    }
    if (!(await this.writesBlocked({ userId, tools }))) {
      return null;
    }
    return this.budgetExhaustedToolResult();
  }

  /**
   * Las herramientas incorporadas que escriben o cargan escrituras cuentan
   * como escritura; el resto sale del efecto declarado por la capacidad.
   */
  private isWriteCall({
    tools,
    descriptor,
    call,
  }: {
    tools: TurnTools;
    descriptor: AiCapabilityDescriptor | undefined;
    call: AiToolCall;
  }): boolean {
    if (call.name === MEMORY_TOOL_ID || call.name === REQUEST_WRITE_TOOLS_ID) {
      return true;
    }
    if (descriptor) {
      return descriptor.effect === 'WRITE';
    }
    return tools.capabilities.some(
      (capability) =>
        capability.id === call.name && capability.effect === 'WRITE',
    );
  }

  /**
   * Carga las escrituras de un módulo activo en este turno. Una negativa llega
   * al modelo como texto claro, sin sumar herramientas ni tocar al usuario.
   */
  private loadWriteTools({
    tools,
    requestedModuleSlug,
  }: {
    tools: TurnTools;
    requestedModuleSlug: unknown;
  }): { content: string; ok: boolean } {
    const request = resolveWriteToolsRequest({
      capabilities: tools.capabilities,
      enabledModuleSlugs: tools.enabledModuleSlugs,
      requestedModuleSlug,
    });
    if (!request.granted) {
      return {
        content: JSON.stringify({
          ok: false,
          error: request.error.code,
          message: request.error.message,
        }),
        ok: false,
      };
    }
    if (!tools.writeModuleSlugs.includes(request.moduleSlug)) {
      tools.writeModuleSlugs.push(request.moduleSlug);
    }
    return {
      content: JSON.stringify({
        ok: true,
        moduleSlug: request.moduleSlug,
        tools: request.writeCapabilityIds,
      }),
      ok: true,
    };
  }

  /**
   * El presupuesto puede agotarse a mitad de una ronda de herramientas: se
   * consulta de nuevo antes de cada escritura, no solo al abrir el turno.
   */
  private async writesBlocked({
    userId,
    tools,
  }: {
    userId: string;
    tools: TurnTools;
  }): Promise<boolean> {
    if (!tools.writesAllowed) {
      return true;
    }
    return !(await this.budget.canWrite({ userId }));
  }

  private budgetExhaustedToolResult(): { content: string; ok: boolean } {
    return {
      content: JSON.stringify({
        ok: false,
        error: AI_BUDGET_EXHAUSTED_CODE,
        message: AI_BUDGET_EXHAUSTED_MESSAGE,
      }),
      ok: false,
    };
  }

  /** La propuesta de memoria no toca el modelo: solo deja el dato pendiente. */ private async proposeMemory({
    ctx,
    memoryProposals,
    moduleSlug,
    call,
  }: {
    ctx: AiExecutionContext;
    memoryProposals: MemoryProposalView[];
    moduleSlug: string | null;
    call: AiToolCall;
  }): Promise<{ content: string; ok: boolean }> {
    const content =
      typeof call.arguments.content === 'string' ? call.arguments.content : '';
    const error = memoryContentError(content);
    if (error) {
      return {
        content: JSON.stringify({
          ok: false,
          error: 'MEMORY_REJECTED',
          message: error,
        }),
        ok: false,
      };
    }
    const memory = await this.memories.propose({
      userId: ctx.userId,
      moduleSlug,
      conversationId: ctx.correlationId,
      content,
    });
    memoryProposals.push({ id: memory.id, content: memory.content });
    return {
      content: JSON.stringify({
        ok: true,
        memoryId: memory.id,
        pendingConfirmation: true,
      }),
      ok: true,
    };
  }

  private async requestCompletion({
    messages,
    definitions,
    preferredProvider,
    inference,
    onEvent,
    signal,
  }: RequestCompletionInput) {
    if (!onEvent || !this.inference.stream) {
      const completion = await this.inference.complete({
        messages,
        tools: definitions,
        preferredProvider,
        inference,
      });
      if (onEvent && completion.content) {
        onEvent({ type: 'chunk', content: completion.content });
      }
      return completion;
    }
    return this.inference.stream({
      messages,
      tools: definitions,
      preferredProvider,
      signal,
      inference,
      onContent: (content) => onEvent({ type: 'chunk', content }),
      onReset: () => onEvent({ type: 'reset' }),
    });
  }

  private buildDefinitions(
    scope: AiToolScope,
    writesAllowed: boolean,
  ): AiToolSpec[] {
    const capabilityTools = scope.descriptors.map((descriptor) => ({
      name: descriptor.id,
      description:
        descriptor.effect === 'WRITE'
          ? `${descriptor.description} Política de acción: ${descriptor.actionPolicy ?? 'FORBIDDEN'}.`
          : descriptor.description,
      parameters: descriptor.inputSchema,
      moduleSlug: descriptor.moduleSlug,
      effect: descriptor.effect,
      ...(descriptor.actionPolicy
        ? { actionPolicy: descriptor.actionPolicy }
        : {}),
    }));
    return [
      ...capabilityTools,
      ...(writesAllowed ? [MEMORY_TOOL] : []),
      ...(writesAllowed && scope.canRequestWriteTools
        ? [REQUEST_WRITE_TOOLS_TOOL]
        : []),
      AI_QUESTION_TOOL,
    ];
  }

  private async resolveIncomingContext(
    userId: string,
    context?: InvocationContextInput,
  ): Promise<ResolvedInvocationContext | null> {
    if (!context) {
      return null;
    }
    if (JSON.stringify(context).length > 6000) {
      throw new BadRequestException('Contexto de invocación demasiado largo');
    }
    const entity = context.entityRef
      ? await this.resolveRequiredEntity(userId, context.entityRef)
      : null;
    return { context, entity };
  }

  /** Una entidad ajena o inexistente rechaza el mensaje antes de guardarlo. */
  private async resolveRequiredEntity(
    userId: string,
    ref: NonNullable<InvocationContextInput['entityRef']>,
  ): Promise<JsonObject> {
    const entity = await this.resolveEntitySnapshot(userId, ref);
    if (!entity) {
      throw new BadRequestException(
        'La entidad no existe o no pertenece al usuario',
      );
    }
    return entity;
  }

  /**
   * Entidad que el usuario está viendo, resuelta a nombre y datos cortos. Si ya
   * no existe se omite: una entidad borrada no debe romper un turno.
   */
  private async resolveEntitySnapshot(
    userId: string,
    ref?: { type: string; id: string },
  ): Promise<JsonObject | null> {
    if (!ref || !this.capabilities.resolveEntity) {
      return null;
    }
    const entity = await this.capabilities.resolveEntity(
      {
        userId,
        invocationId: randomUUID(),
        correlationId: 'context-entity',
      },
      ref,
    );
    return entity && typeof entity === 'object' && !Array.isArray(entity)
      ? entity
      : null;
  }

  private availableCapabilities(): AiCapabilityDescriptor[] {
    return [...this.capabilities.discover()];
  }

  private async refreshSummary({
    userId,
    conversationId,
    clientMessageId,
    currentSummary,
    history,
  }: {
    userId: string;
    conversationId: string;
    clientMessageId?: string;
    currentSummary: string | null;
    history: readonly AiConversationMessage[];
  }): Promise<void> {
    if (history.length < SUMMARY_AFTER_MESSAGES || history.length % 10 !== 0) {
      return;
    }
    const messagesToSummarize = history.slice(0, -SUMMARY_RECENT_MESSAGES);
    if (!messagesToSummarize.length) {
      return;
    }
    const inference: AiConversationInferenceContext = {
      userId,
      conversationId,
      turnKey: clientMessageId ?? conversationId,
      callKey: `summary:${history.length}`,
      task: AI_CONVERSATION_INFERENCE_TASK.SUMMARY,
    };
    try {
      const summary = await this.inference.summarize(
        [
          ...(currentSummary
            ? [
                {
                  role: 'system' as const,
                  content: `Resumen anterior:\n${currentSummary}`,
                },
              ]
            : []),
          ...messagesToSummarize,
        ],
        inference,
      );
      if (summary) {
        await this.conversations.saveSummary(userId, conversationId, summary);
      }
    } catch {
      // Summary is an optional private convenience; a failed summary does not block a turn.
    }
  }
}
