import { MINUTE_MS } from '@personal-os/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Logger,
  Param,
  Post,
  Query,
  Req,
  RequestTimeoutException,
  Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  CurrentUser,
  CursorQueryDto,
  decodeCursor,
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  Timeout,
  toCursorPage,
} from '@personal-os/core';
import {
  AiOrchestrator,
  type AiConversationAnswer,
} from '../application/ai.orchestrator';
import { groupByAssistantMessage } from '../application/ai-conversation-attachments';
import { questionsByAssistantMessage } from '../application/ai-conversation-questions';
import {
  toolCallsByAssistantMessage,
  toolResultsByCallId,
} from '../application/ai-conversation-tools';
import type { StoredAiActionView } from '../../actions/application/ai-action-view';
import { AiActionsService } from '../../actions/application/ai-actions.service';
import { AiMemoriesService } from '../../memories/ai-memories.service';
import {
  conversationStreamError,
  conversationTurnTimeoutError,
  settleConversationTurnWithDeadline,
  type ConversationStreamError,
  type ConversationTurnOutcome,
} from '../application/ai-conversation-stream';
import { ConversationEventStream } from './conversation-event-stream';
import { AiBudgetService } from '../application/ai-budget.service';
import {
  AiConversationStore,
  type ConversationCursorPoint,
  type ListedConversation,
} from '../application/ai-conversation.store';
import {
  AiBudgetUsageDto,
  AiConversationAnswerDto,
  AiConversationCreatedDto,
  AiConversationDetailDto,
  AiConversationPageDto,
  AiConversationQuestionDto,
  AiConversationSummaryDto,
  SendAiConversationMessageDto,
  CreateAiConversationDto,
  AiConversationLatestDto,
  LatestAiConversationQueryDto,
} from './dto/ai-conversation.dto';
import type { AiQuestionView } from '../application/ai-question-rules';

/**
 * Un turno hace hasta cuatro rondas de herramientas, así que el límite global
 * de 5 s cortaría la respuesta con el trabajo a medias. Al agotarse el tope el
 * mensaje del usuario ya está guardado: repetir su `clientMessageId` devuelve
 * la respuesta si terminó o retoma el turno.
 */
const AGENT_TIMEOUT_MS = 30_000;

/**
 * Plazo del turno dentro del stream. Al vencer se emite `error` con
 * `TURN_TIMEOUT` y el socket cierra limpio; el turno sigue en segundo plano.
 */
const STREAM_TURN_DEADLINE_MS = 45_000;

/** El freno global de gasto del chat responde 429 antes de abrir el flujo. */
const COST_LIMIT_STATUS: number = HttpStatus.TOO_MANY_REQUESTS;

/**
 * Tope de la ruta, por encima del plazo del turno: el interceptor general no
 * debe cortar un stream en curso (lo hacía a los 30 s y el socket moría sin
 * `done`). El plazo real lo administra el controlador.
 */
const AGENT_REQUEST_TIMEOUT_MS = MINUTE_MS;

function isVisibleMessage(role: string): role is 'user' | 'assistant' {
  return role === 'user' || role === 'assistant';
}

function errorDetail(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function decodeConversationCursor(
  cursor: string | undefined,
): ConversationCursorPoint | null {
  if (!cursor) {
    return null;
  }
  const point = decodeCursor(cursor);
  return { updatedAt: new Date(point.key), id: point.id };
}

function toConversationSummary(
  conversation: ListedConversation,
): AiConversationSummaryDto {
  const { _count, ...summary } = conversation;
  return { ...summary, messageCount: _count.messages };
}

/** Las opciones viajan como lista propia del cliente, no como la guardada. */
function toQuestionDto(question: AiQuestionView): AiConversationQuestionDto {
  return { ...question, options: [...question.options] };
}

function toConversationDetail({
  conversation,
  actions,
  memoryProposals,
}: {
  conversation: Awaited<ReturnType<AiConversationStore['findOwned']>>;
  actions: readonly StoredAiActionView[];
  memoryProposals: readonly { id: string; content: string; createdAt: Date }[];
}): AiConversationDetailDto {
  const groups = groupByAssistantMessage({
    messages: conversation.messages,
    items: actions,
  });
  const toolGroups = toolCallsByAssistantMessage({
    messages: conversation.messages,
    results: toolResultsByCallId(conversation.messages),
  });
  const questionGroups = questionsByAssistantMessage(conversation.messages);
  const memoryGroups = groupByAssistantMessage({
    messages: conversation.messages,
    items: memoryProposals,
  });
  const messages = conversation.messages.flatMap((message, index) => {
    if (!isVisibleMessage(message.role) || message.content.length === 0) {
      return [];
    }
    const turnActions = groups[index] ?? [];
    const turnToolCalls = toolGroups[index] ?? [];
    const turnMemory = memoryGroups[index]?.[0];
    const turnQuestion = questionGroups[index];
    return [
      {
        role: message.role,
        content: message.content,
        createdAt: message.createdAt,
        ...(turnActions.length ? { actions: [...turnActions] } : {}),
        ...(turnToolCalls.length ? { toolCalls: [...turnToolCalls] } : {}),
        ...(turnQuestion ? { question: toQuestionDto(turnQuestion) } : {}),
        ...(turnMemory
          ? {
              memoryProposal: {
                id: turnMemory.id,
                content: turnMemory.content,
              },
            }
          : {}),
      },
    ];
  });
  return {
    id: conversation.id,
    title: conversation.title,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    context:
      conversation.invocationContext as AiConversationDetailDto['context'],
    messages,
  };
}

@ApiTags('intelligence-conversations')
@ApiBearerAuth('access-token')
@Controller('intelligence/conversations')
export class AiConversationController {
  private readonly logger = new Logger(AiConversationController.name);

  constructor(
    private readonly conversations: AiConversationStore,
    private readonly orchestrator: AiOrchestrator,
    private readonly actions: AiActionsService,
    private readonly memories: AiMemoriesService,
    private readonly budget: AiBudgetService,
  ) {}

  @Post()
  @Timeout(AGENT_TIMEOUT_MS)
  @ApiOperation({ summary: 'Crear una conversación privada del agente' })
  @ApiCreatedResponse({ type: AiConversationCreatedDto })
  @ApiBadRequestResponse({
    description: 'Contexto inválido o entidad no accesible',
  })
  create(
    @CurrentUser('sub') userId: string,
    @Body() body?: CreateAiConversationDto,
  ) {
    return this.orchestrator.createConversation(userId, body?.context);
  }

  @Get()
  @ApiOperation({ summary: 'Listar las conversaciones propias por cursor' })
  @ApiQuery({
    name: 'cursor',
    required: false,
    description: 'Cursor opaco de la página anterior',
    schema: { type: 'string' },
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Cantidad de conversaciones por página',
    schema: {
      type: 'integer',
      minimum: 1,
      maximum: MAX_PAGE_LIMIT,
      default: DEFAULT_PAGE_LIMIT,
    },
  })
  @ApiOkResponse({ type: AiConversationPageDto })
  @ApiBadRequestResponse({ description: 'Cursor o límite inválido' })
  async list(
    @CurrentUser('sub') userId: string,
    @Query() query: CursorQueryDto,
  ): Promise<AiConversationPageDto> {
    // `CursorQueryDto` ya valida el rango y aplica el tamaño por defecto.
    const limit = query.limit;
    const rows = await this.conversations.list({
      userId,
      limit,
      after: decodeConversationCursor(query.cursor),
    });
    const page = toCursorPage(rows, limit, (row) =>
      row.updatedAt.toISOString(),
    );
    return { ...page, items: page.items.map(toConversationSummary) };
  }

  @Get('latest')
  @ApiOperation({
    summary: 'Recuperar la conversación propia más reciente de un contexto',
  })
  @ApiOkResponse({ type: AiConversationLatestDto })
  @ApiBadRequestResponse({
    description: 'La clave de contexto debe ser SHA-256 hexadecimal',
  })
  async latest(
    @CurrentUser('sub') userId: string,
    @Query() query: LatestAiConversationQueryDto,
  ) {
    const conversation = await this.conversations.findLatestByContext(
      userId,
      query.context.toLowerCase(),
    );
    if (!conversation) {
      return { conversation: null };
    }
    return {
      conversation: toConversationDetail({
        conversation,
        actions: await this.actions.listForConversation(
          userId,
          conversation.id,
        ),
        memoryProposals: await this.memories.listPendingForConversation(
          userId,
          conversation.id,
        ),
      }),
    };
  }

  @Get('usage')
  @ApiOperation({ summary: 'Uso diario del presupuesto de IA del usuario' })
  @ApiOkResponse({ type: AiBudgetUsageDto })
  async usage(@CurrentUser('sub') userId: string): Promise<AiBudgetUsageDto> {
    return this.budget.getUsage({ userId });
  }

  @Get(':conversationId')
  @ApiOperation({ summary: 'Recuperar una conversación propia' })
  @ApiOkResponse({ type: AiConversationDetailDto })
  @ApiNotFoundResponse({ description: 'Conversación no encontrada' })
  async get(
    @CurrentUser('sub') userId: string,
    @Param('conversationId') conversationId: string,
  ) {
    const conversation = await this.conversations.findOwned(
      userId,
      conversationId,
    );
    return toConversationDetail({
      conversation,
      actions: await this.actions.listForConversation(userId, conversationId),
      memoryProposals: await this.memories.listPendingForConversation(
        userId,
        conversationId,
      ),
    });
  }

  @Post(':conversationId/messages')
  @Timeout(AGENT_REQUEST_TIMEOUT_MS)
  @ApiOperation({
    summary:
      'Enviar un mensaje, ejecutar capacidades y responder JSON o text/event-stream',
  })
  @ApiCreatedResponse({ type: AiConversationAnswerDto })
  @ApiOkResponse({
    description:
      'Flujo text/event-stream con start, status, tool_start, tool_end, question, chunk, reset, done y error cuando stream=true',
  })
  @ApiBadRequestResponse({ description: 'Mensaje vacío o demasiado largo' })
  @ApiNotFoundResponse({ description: 'Conversación no encontrada' })
  @ApiTooManyRequestsResponse({
    description: 'Freno global de gasto de IA alcanzado',
  })
  @ApiServiceUnavailableResponse({ description: 'Inferencia no disponible' })
  async sendMessage(
    @CurrentUser('sub') userId: string,
    @Param('conversationId') conversationId: string,
    @Body() dto: SendAiConversationMessageDto,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const input = {
      userId,
      conversationId,
      content: dto.content.trim(),
      context: dto.context,
      clientMessageId: dto.clientMessageId,
      answerToQuestionId: dto.answerToQuestionId,
    };
    if (dto.stream === true) {
      await this.streamMessage({ input, response });
      return;
    }
    const answer = await this.orchestrator.sendMessage(input);
    response.status(HttpStatus.CREATED).json({
      data: answer,
      meta: {
        timestamp: new Date().toISOString(),
        path: request.url,
        requestId: (request as Request & { id?: string }).id,
      },
    });
  }

  private async streamMessage({
    input,
    response,
  }: {
    input: Parameters<AiOrchestrator['sendMessage']>[0];
    response: Response;
  }): Promise<void> {
    const abortController = new AbortController();
    const stream = new ConversationEventStream(response);
    response.on('close', () => {
      stream.markClientClosed();
      if (!response.writableEnded) {
        abortController.abort();
      }
    });

    try {
      const outcome = await settleConversationTurnWithDeadline(
        this.orchestrator.sendMessage({
          ...input,
          onEvent: (event) => stream.write(event),
          signal: abortController.signal,
        }),
        STREAM_TURN_DEADLINE_MS,
      );
      // El freno global de gasto conserva su 429 antes de abrir el flujo; el
      // resto de los fallos siguen cerrando con un evento `error`.
      if (
        outcome.kind === 'failed' &&
        !stream.hasStarted() &&
        outcome.error instanceof HttpException &&
        outcome.error.getStatus() === COST_LIMIT_STATUS
      ) {
        throw outcome.error;
      }
      if (outcome.kind === 'timedOut' && !stream.hasStarted()) {
        throw new RequestTimeoutException(
          'El agente no respondió antes del plazo',
        );
      }
      this.closeCompletedTurn({ stream, outcome });
      this.reportStreamFailure({
        stream,
        outcome,
        conversationId: input.conversationId,
        wasAborted: abortController.signal.aborted,
      });
    } finally {
      stream.close();
    }
  }

  /**
   * El turno terminó: si el orquestador no escribió `done`, se escribe aquí para
   * que el cliente nunca reciba un socket cerrado sin evento final.
   */
  private closeCompletedTurn({
    stream,
    outcome,
  }: {
    stream: ConversationEventStream;
    outcome: ConversationTurnOutcome<AiConversationAnswer>;
  }): void {
    if (outcome.kind !== 'completed' || stream.hasTerminalEvent()) {
      return;
    }
    stream.write({ type: 'done', ...outcome.answer });
  }

  /** Escribe el `error` tipado que explica por qué el turno no cerró con `done`. */
  private reportStreamFailure({
    stream,
    outcome,
    conversationId,
    wasAborted,
  }: {
    stream: ConversationEventStream;
    outcome: ConversationTurnOutcome<AiConversationAnswer>;
    conversationId: string;
    wasAborted: boolean;
  }): void {
    if (outcome.kind === 'completed' || wasAborted) {
      return;
    }
    const failure = this.streamFailureFor(outcome);
    this.logger.warn(
      {
        conversationId,
        code: failure.code,
        detail:
          outcome.kind === 'failed'
            ? errorDetail(outcome.error)
            : 'turn deadline reached',
      },
      'El turno del agente no terminó',
    );
    stream.write({
      type: 'error',
      code: failure.code,
      message: failure.message,
    });
  }

  private streamFailureFor(
    outcome: Exclude<
      ConversationTurnOutcome<AiConversationAnswer>,
      { kind: 'completed' }
    >,
  ): ConversationStreamError {
    return outcome.kind === 'timedOut'
      ? conversationTurnTimeoutError()
      : conversationStreamError(outcome.error);
  }

  @Delete(':conversationId')
  @ApiOperation({ summary: 'Borrar una conversación propia y sus mensajes' })
  @ApiOkResponse({
    schema: { type: 'object', properties: { deleted: { type: 'boolean' } } },
  })
  @ApiNotFoundResponse({ description: 'Conversación no encontrada' })
  async remove(
    @CurrentUser('sub') userId: string,
    @Param('conversationId') conversationId: string,
  ) {
    await this.conversations.deleteOwned(userId, conversationId);
    return { deleted: true };
  }
}
