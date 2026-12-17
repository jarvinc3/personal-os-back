import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { MINUTE_MS } from '@personal-os/contracts';
import { Timeout } from '@personal-os/core';
import { Roles } from '../roles/ai-role.decorator';
import { ReplayRoutedSignalsDto } from './dto/replay-routed-signals.dto';
import { AiSignalReplayResponseDto } from './dto/ai-signal-replay-response.dto';
import { AiSignalReplayService } from './ai-signal-replay.service';

const REPLAY_TIMEOUT_MS = 2 * MINUTE_MS;

@ApiTags('intelligence')
@ApiBearerAuth('access-token')
@Controller('intelligence/admin/signals')
export class AiSignalReplayController {
  constructor(private readonly replayService: AiSignalReplayService) {}

  @Post('replay')
  @Roles('ADMIN')
  @HttpCode(200)
  @Timeout(REPLAY_TIMEOUT_MS)
  @ApiOperation({
    summary:
      'Reintenta señales de correo atascadas en ai.signal.routed DEAD (solo ADMIN)',
  })
  @ApiOkResponse({ type: AiSignalReplayResponseDto })
  @ApiBadRequestResponse({ description: 'Filtros o rango de fechas inválidos' })
  @ApiForbiddenResponse({ description: 'El usuario no tiene rol ADMIN' })
  replay(@Body() dto: ReplayRoutedSignalsDto) {
    return this.replayService.replay(dto);
  }
}
