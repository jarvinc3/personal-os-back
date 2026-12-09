import { Controller, Get, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '@personal-os/core';
import { AiActionsService } from '../application/ai-actions.service';
import type { AiActionHistoryView } from '../application/ai-action-view';
import { AiActionDto, AiActionResultDto } from './ai-actions.dto';

@ApiTags('intelligence-actions')
@ApiBearerAuth('access-token')
@Controller('intelligence/actions')
export class AiActionsController {
  constructor(private readonly actions: AiActionsService) {}

  @Get()
  @ApiOperation({ summary: 'Listar acciones propias del agente' })
  @ApiOkResponse({ type: [AiActionDto] })
  async list(@CurrentUser('sub') userId: string) {
    return (await this.actions.listForUser(userId)).map((action) =>
      this.toDto(action),
    );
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

  private toDto(action: AiActionHistoryView): AiActionDto {
    return {
      id: action.id,
      actionType: action.actionType,
      targetModule: action.targetModule,
      policy: action.policy,
      status: action.status,
      outcome: action.outcome,
      title: action.title,
      payload: action.payload,
      result: action.result,
      createdAt: action.createdAt,
      executedAt: action.executedAt,
      conversationId: action.conversationId,
      actionVersion: action.actionVersion,
      confirmedAt: action.confirmedAt,
      cancelledAt: action.cancelledAt,
      undoneAt: action.undoneAt,
      undoable: action.undoable,
      undoBlockedCode: action.undoBlockedCode,
      undoBlockedReason: action.undoBlockedReason,
    };
  }
}
