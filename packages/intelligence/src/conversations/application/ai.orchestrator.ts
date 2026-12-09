import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  AI_CONVERSATION_INFERENCE,
  AI_CAPABILITY_REGISTRY,
  AiCapabilityError,
  type AiConversationInferencePort,
  type AiConversationMessage,
  type AiToolSpec,
  type AiCapabilityDescriptor,
  type AiCapabilityRegistryPort,
  type AiExecutionContext,
  type AiToolCall,
  type JsonObject,
} from '@personal-os/contracts';
import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@personal-os/database';
import { parseUserPreferences, UsersService } from '@personal-os/users';
import type { AiInvocationContext } from '@personal-os/core';
import {
  aiInvocationContextKey,
  readInvocationContext,
} from './ai-invocation-context-key';
import { AiContextAssembler } from './ai-context-assembler';
import { groupActionsByAssistantMessage } from './ai-conversation-actions';
import {
  AiConversationStore,
  type StoredTurnMessage,
} from './ai-conversation.store';
import {
  AiActionsService,
  type AiActionResult,
} from '../../actions/application/ai-actions.service';
import {
  toolCallLabel,
  toolStartLabel,
  toolSummary,
} from '../../capabilities/ai-tool-labels';
import { AiDailyMessageLimit } from './ai-daily-message-limit.service';
import { AiMemoriesService } from '../../memories/ai-memories.service';
import {
  memoryContentError,
  memoryContextLines,
  memoryModuleFromRoute,
} from '../../memories/ai-memory-rules';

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

export type MemoryProposalView = { id: string; content: string };

type InvocationContextInput = AiInvocationContext;

export type AiConversationActionView = {
  id: string;
  actionType: string;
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
  actions: AiConversationActionView[];
  memoryProposal?: MemoryProposalView;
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
  | ({ type: 'done' } & AiConversationAnswer)
  | { type: 'error'; message: string; code?: string };

export type SendMessageInput = {
  userId: string;
  conversationId: string;
  content: string;
  context?: InvocationContextInput;
  clientMessageId?: string;
  onEvent?: (event: AiConversationStreamEvent) => void;
  signal?: AbortSignal;
};

type GenerateTurnInput = {
  userId: string;
  conversationId: string;
  context: unknown;
  entity: JsonObject | null;
  descriptors: AiCapabilityDescriptor[];
  definitions: AiToolSpec[];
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

type RequestCompletionInput = {
  messages: readonly AiConversationMessage[];
  definitions?: readonly AiToolSpec[];
  preferredProvider?: string | null;
  onEvent?: (event: AiConversationStreamEvent) => void;
  signal?: AbortSignal;
};

/** Lo que los ajustes del dueño aportan al turno. */
type TurnPreferences = {
  tone: string | null;
  defaultProvider: string | null;
  defaults: JsonObject | null;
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
    private readonly dailyLimit: AiDailyMessageLimit,
    private readonly memories: AiMemoriesService,
    @Optional()
    private readonly users?: UsersService,
  ) {}

  /**
   * Ajustes de IA del dueño y sus valores por defecto para el turno. Sin la API
   * pública de usuarios a mano se usa el tono equilibrado y el proveedor del
   * pool, que es el comportamiento de siempre.
   */
  private async turnPreferences(userId: string): Promise<TurnPreferences> {
    if (!this.users) {
      return { tone: null, defaultProvider: null, defaults: null };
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

    // El reintento del mismo turno no gasta cuota: su mensaje ya está guardado.
    if (!previousTurn.user) {
      await this.dailyLimit.assertCanSend({ userId });
    }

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
    await this.refreshSummary(
      userId,
      conversationId,
      conversation.summary,
      conversation.messages,
    );
    const latest = await this.conversations.findOwned(userId, conversationId);
    const descriptors = this.availableCapabilities();
    const definitions = this.buildDefinitions(descriptors);
    const answer = await this.generateTurn({
      userId,
      conversationId,
      context: contextForTurn,
      entity,
      descriptors,
      definitions,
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
    history: readonly TimedHistoryMessage[];
    onEvent?: (event: AiConversationStreamEvent) => void;
  }): Promise<AiConversationAnswer> {
    const actions = await this.replayedTurnActions({
      userId,
      conversationId,
      assistantCreatedAt: assistant.createdAt,
      history,
    });
    const answer: AiConversationAnswer = {
      conversationId,
      answer: assistant.content,
      provider: assistant.provider ?? 'saved',
      model: assistant.model ?? 'saved',
      actions,
    };
    onEvent?.({ type: 'start', conversationId });
    onEvent?.({ type: 'chunk', content: answer.answer });
    onEvent?.({ type: 'done', ...answer });
    return answer;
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
    const groups = groupActionsByAssistantMessage({
      messages: history,
      actions,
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
    descriptors,
    definitions,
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
    const moduleSlug = memoryModuleFromRoute(
      readInvocationContext(context)?.route,
    );
    const memoryViews = await this.memories.contextFor({ userId, moduleSlug });
    const preferences = await this.turnPreferences(userId);
    const messages = await this.contextAssembler.assemble({
      ctx,
      descriptors,
      history,
      memories: memoryContextLines(memoryViews.map((memory) => memory.content)),
      summary,
      invocationContext: context,
      entity,
      tone: preferences.tone,
      userDefaults: preferences.defaults,
    });
    const proposedActions: AiActionResult[] = [];
    const memoryProposals: MemoryProposalView[] = [];
    const pendingMessages: AiConversationMessage[] = [];
    let completion = await this.requestCompletion({
      messages,
      definitions,
      preferredProvider: preferences.defaultProvider,
      onEvent,
      signal,
    });

    for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
      if (!completion.toolCalls.length) {
        break;
      }
      onEvent?.({ type: 'status', message: TOOL_STATUS });
      onEvent?.({ type: 'reset' });
      const assistantToolCall: AiConversationMessage = {
        role: 'assistant',
        content: completion.content,
        toolCalls: completion.toolCalls,
      };
      messages.push(assistantToolCall);
      pendingMessages.push(assistantToolCall);

      for (const call of completion.toolCalls) {
        const toolMessage = await this.executeTool({
          ctx,
          descriptors,
          proposedActions,
          memoryProposals,
          moduleSlug,
          call,
          onEvent,
        });
        messages.push(toolMessage);
        pendingMessages.push(toolMessage);
      }
      completion = await this.requestCompletion({
        messages,
        definitions: round + 1 < MAX_TOOL_ROUNDS ? definitions : undefined,
        preferredProvider: preferences.defaultProvider,
        onEvent,
        signal,
      });
    }

    const answerText = completion.content.trim() || EMPTY_ANSWER;
    if (!completion.content.trim()) {
      onEvent?.({ type: 'chunk', content: answerText });
    }
    await this.conversations.appendTurn({
      userId,
      conversationId,
      messages: [
        ...pendingMessages.map((message) => ({ message })),
        {
          message: { role: 'assistant', content: answerText },
          clientMessageId,
          provider: completion.provider,
          model: completion.model,
        },
      ],
    });
    await this.memories.markUsed(
      userId,
      memoryViews.map((memory) => memory.id),
    );
    return {
      conversationId,
      answer: answerText,
      provider: completion.provider,
      model: completion.model,
      ...(memoryProposals[0] ? { memoryProposal: memoryProposals[0] } : {}),
      actions: proposedActions.map(({ outcome, action }) => ({
        id: action.id,
        actionType: action.actionType,
        targetModule: action.targetModule,
        policy: action.policy,
        status: action.status,
        payload: action.payload,
        result: action.result,
        outcome,
        createdAt: action.createdAt,
      })),
    };
  }

  private async executeTool({
    ctx,
    descriptors,
    proposedActions,
    memoryProposals,
    moduleSlug,
    call,
    onEvent,
  }: {
    ctx: AiExecutionContext;
    descriptors: readonly AiCapabilityDescriptor[];
    proposedActions: AiActionResult[];
    memoryProposals: MemoryProposalView[];
    moduleSlug: string | null;
    call: AiToolCall;
    onEvent?: (event: AiConversationStreamEvent) => void;
  }): Promise<AiConversationMessage> {
    const descriptor = descriptors.find((item) => item.id === call.name);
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
      descriptor,
      proposedActions,
      memoryProposals,
      moduleSlug,
      call,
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
      role: 'tool',
      toolCallId: call.id,
      name: call.name,
      content: outcome.content,
    };
  }

  /** Ejecuta una llamada y devuelve lo que ve el modelo, sin publicar eventos. */
  private async executeToolCall({
    ctx,
    descriptor,
    proposedActions,
    memoryProposals,
    moduleSlug,
    call,
  }: {
    ctx: AiExecutionContext;
    descriptor: AiCapabilityDescriptor | undefined;
    proposedActions: AiActionResult[];
    memoryProposals: MemoryProposalView[];
    moduleSlug: string | null;
    call: AiToolCall;
  }): Promise<{ content: string; ok: boolean; actionId?: string }> {
    if (call.name === MEMORY_TOOL_ID) {
      return this.proposeMemory({
        ctx,
        memoryProposals,
        moduleSlug,
        call,
      });
    }
    if (!descriptor) {
      return {
        content: JSON.stringify({ ok: false, error: 'CAPABILITY_NOT_FOUND' }),
        ok: false,
      };
    }
    if (descriptor.effect === 'WRITE') {
      try {
        const action = await this.actions.propose({
          ctx,
          capability: descriptor,
          rawArguments: call.arguments,
          origin: {
            type: 'AGENT_CONVERSATION',
            reference: `${ctx.correlationId}:${ctx.invocationId}:${call.id}`,
            conversationId: ctx.correlationId,
          },
        });
        proposedActions.push(action);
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

  /** La propuesta de memoria no toca el modelo: solo deja el dato pendiente. */
  private async proposeMemory({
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
    onEvent,
    signal,
  }: RequestCompletionInput) {
    if (!onEvent || !this.inference.stream) {
      const completion = await this.inference.complete(
        messages,
        definitions,
        preferredProvider,
      );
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
      onContent: (content) => onEvent({ type: 'chunk', content }),
      onReset: () => onEvent({ type: 'reset' }),
    });
  }

  private buildDefinitions(
    descriptors: readonly AiCapabilityDescriptor[],
  ): AiToolSpec[] {
    const capabilityTools = descriptors.map((descriptor) => ({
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
    return [...capabilityTools, MEMORY_TOOL];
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

  private async refreshSummary(
    userId: string,
    conversationId: string,
    currentSummary: string | null,
    history: readonly AiConversationMessage[],
  ): Promise<void> {
    if (history.length < SUMMARY_AFTER_MESSAGES || history.length % 10 !== 0) {
      return;
    }
    const messagesToSummarize = history.slice(0, -SUMMARY_RECENT_MESSAGES);
    if (!messagesToSummarize.length) {
      return;
    }
    try {
      const summary = await this.inference.summarize([
        ...(currentSummary
          ? [
              {
                role: 'system' as const,
                content: `Resumen anterior:\n${currentSummary}`,
              },
            ]
          : []),
        ...messagesToSummarize,
      ]);
      if (summary) {
        await this.conversations.saveSummary(userId, conversationId, summary);
      }
    } catch {
      // Summary is an optional private convenience; a failed summary does not block a turn.
    }
  }
}
