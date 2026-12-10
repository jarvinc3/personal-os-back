import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentUser,
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  decodeCursor,
  toCursorPage,
} from '@personal-os/core';
import { AiActionsService } from '../application/ai-actions.service';
import type { AiActionListQuery } from '../application/ai-action-list';
import type { AiActionHistoryView } from '../application/ai-action-view';
import {
  AiActionDto,
  AiActionListItemDto,
  AiActionPageDto,
  AiActionResultDto,
  ListAiActionsQueryDto,
} from './ai-actions.dto';

function decodeActionCursor(
  cursor: string | undefined,
): AiActionListQuery['after'] {
  if (!cursor) {
    return null;
  }
  const point = decodeCursor(cursor);
  return { createdAt: new Date(point.key), id: point.id };
}

@ApiTags('intelligence-actions')
@ApiBearerAuth('access-token')
@Controller('intelligence/actions')
export class AiActionsController {
  constructor(private readonly actions: AiActionsService) {}

  @Get()
  @ApiOperation({ summary: 'Listar las acciones propias por cursor y filtros' })
  @ApiQuery({
    name: 'cursor',
    required: false,
    description: 'Cursor opaco de la página anterior',
    schema: { type: 'string' },
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Cantidad de acciones por página',
    schema: {
      type: 'integer',
      minimum: 1,
      maximum: MAX_PAGE_LIMIT,
      default: DEFAULT_PAGE_LIMIT,
    },
  })
  @ApiOkResponse({ type: AiActionPageDto })
  @ApiBadRequestResponse({
    description: 'Cursor, límite, filtros o fechas inválidas',
  })
  async list(
    @CurrentUser('sub') userId: string,
    @Query() query: ListAiActionsQueryDto,
  ): Promise<AiActionPageDto> {
    const limit = query.limit;
    const rows = await this.actions.listForUser(userId, {
      limit,
      after: decodeActionCursor(query.cursor),
      module: query.module,
      state: query.state,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
    });
    const page = toCursorPage(rows, limit, (row) =>
      row.createdAt.toISOString(),
    );
    return { ...page, items: page.items.map((row) => this.toListItem(row)) };
  }

  @Get(':actionId')
  @ApiOperation({ summary: 'Leer una acción propia del agente' })
  @ApiOkResponse({ type: AiActionDto })
  async get(
    @CurrentUser('sub') userId: string,
    @Param('actionId') actionId: string,
  ) {
    return this.toDto(await this.actions.findView(userId, actionId));
  }

  @Post(':actionId/confirm')
  @ApiOperation({ summary: 'Confirmar una acción pendiente del agente' })
  @ApiOkResponse({ type: AiActionResultDto })
  async confirm(
    @CurrentUser('sub') userId: string,
    @Param('actionId') actionId: string,
  ) {
    const result = await this.actions.confirm(userId, actionId);
    return { outcome: result.outcome, action: this.toDto(result.action) };
  }

  @Post(':actionId/cancel')
  @ApiOperation({ summary: 'Cancelar una acción pendiente del agente' })
  @ApiOkResponse({ type: AiActionResultDto })
  async cancel(
    @CurrentUser('sub') userId: string,
    @Param('actionId') actionId: string,
  ) {
    const result = await this.actions.cancel(userId, actionId);
    return { outcome: result.outcome, action: this.toDto(result.action) };
  }

  @Post(':actionId/undo')
  @ApiOperation({ summary: 'Deshacer una acción aplicada del agente' })
  @ApiOkResponse({ type: AiActionResultDto })
  @ApiConflictResponse({
    description:
      'La acción no se puede deshacer; `details.reason` dice por qué',
  })
  async undo(
    @CurrentUser('sub') userId: string,
    @Param('actionId') actionId: string,
  ) {
    const result = await this.actions.undo(userId, actionId);
    return { outcome: result.outcome, action: this.toDto(result.action) };
  }

  private toListItem(action: AiActionHistoryView): AiActionListItemDto {
    return {
      id: action.id,
      actionType: action.actionType,
      targetModule: action.targetModule,
      title: action.title,
      origin: action.origin,
      source: action.source,
      status: action.status,
      outcome: action.outcome,
      provider: action.provider,
      model: action.model,
      createdAt: action.createdAt,
      executedAt: action.executedAt,
      groupId: action.groupId,
      undoable: action.undoable,
      undoBlockedCode: action.undoBlockedCode,
      undoBlockedReason: action.undoBlockedReason,
    };
  }

  private toDto(action: AiActionHistoryView): AiActionDto {
    return {
      id: action.id,
      actionType: action.actionType,
      targetModule: action.targetModule,
      policy: action.policy,
      status: action.status,
      outcome: action.outcome,
      title: action.title,
      origin: action.origin,
      source: action.source,
      payload: action.payload,
      preview: action.preview,
      provider: action.provider,
      model: action.model,
      result: action.result,
      createdAt: action.createdAt,
      executedAt: action.executedAt,
      conversationId: action.conversationId,
      actionVersion: action.actionVersion,
      groupId: action.groupId,
      confirmedAt: action.confirmedAt,
      cancelledAt: action.cancelledAt,
      undoneAt: action.undoneAt,
      undoable: action.undoable,
      undoBlockedCode: action.undoBlockedCode,
      undoBlockedReason: action.undoBlockedReason,
    };
  }
}
