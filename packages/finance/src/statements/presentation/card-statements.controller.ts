import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser, RequiresEnabledModule } from '@personal-os/core';
import { CursorQueryDto } from '@personal-os/core';
import { CardStatementsService } from '../application/card-statements.service';
import {
  CardStatementDetailResponseDto,
  CardStatementPageResponseDto,
} from './dto/statement-response.dto';
import { SuccessResponseDto } from '../../shared/presentation/success-response.dto';
import { UpdateCardStatementDto } from './dto/update-card-statement.dto';

@ApiTags('finance')
@ApiBearerAuth('access-token')
@RequiresEnabledModule('finance')
@Controller('finance')
export class CardStatementsController {
  constructor(private readonly statements: CardStatementsService) {}

  @Get('cards/:id/statements')
  @ApiOperation({ summary: 'Estados de facturación de una tarjeta de crédito' })
  @ApiOkResponse({ type: CardStatementPageResponseDto })
  list(
    @CurrentUser('sub') userId: string,
    @Param('id') id: string,
    @Query() query: CursorQueryDto,
  ) {
    return this.statements.listCardStatements({
      userId,
      cardId: id,
      query,
      now: new Date(),
    });
  }

  @Get('cards/:id/statements/:statementId')
  @ApiOperation({
    summary: 'Detalle del estado de cuenta con movimientos y pagos',
  })
  @ApiOkResponse({ type: CardStatementDetailResponseDto })
  detail(
    @CurrentUser('sub') userId: string,
    @Param('id') id: string,
    @Param('statementId') statementId: string,
  ) {
    return this.statements.getStatementDetail({
      userId,
      cardId: id,
      statementId,
      now: new Date(),
    });
  }

  @Patch('cards/:id/statements/:statementId')
  @ApiParam({ name: 'statementId', type: String })
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    summary:
      'Edita el mínimo, el saldo de cierre o el vencimiento del estado de cuenta',
  })
  @ApiOkResponse({ type: SuccessResponseDto })
  update(
    @CurrentUser('sub') userId: string,
    @Param() params: { id: string; statementId: string },
    @Body() dto: UpdateCardStatementDto,
  ) {
    return this.statements
      .updateStatement({
        userId,
        cardId: params.id,
        statementId: params.statementId,
        dto,
      })
      .then(() => ({ success: true }));
  }
}
