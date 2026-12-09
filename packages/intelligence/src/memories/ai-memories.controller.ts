import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '@personal-os/core';
import { AiMemoriesService } from './ai-memories.service';
import {
  AiMemoryDto,
  ListAiMemoriesQueryDto,
  UpdateAiMemoryDto,
} from './dto/ai-memory.dto';

@ApiTags('intelligence-memories')
@ApiBearerAuth('access-token')
@Controller('intelligence/memories')
export class AiMemoriesController {
  constructor(private readonly memories: AiMemoriesService) {}

  @Get()
  @ApiOperation({ summary: 'Listar los datos que el agente recuerda' })
  @ApiOkResponse({ type: [AiMemoryDto] })
  list(
    @CurrentUser('sub') userId: string,
    @Query() query: ListAiMemoriesQueryDto,
  ) {
    return this.memories.list({
      userId,
      moduleSlug: query.moduleSlug,
      status: query.status,
    });
  }

  @Patch(':memoryId')
  @ApiOperation({ summary: 'Editar un dato recordado; queda confirmado' })
  @ApiOkResponse({ type: AiMemoryDto })
  @ApiNotFoundResponse({ description: 'Memoria no encontrada' })
  update(
    @CurrentUser('sub') userId: string,
    @Param('memoryId') memoryId: string,
    @Body() dto: UpdateAiMemoryDto,
  ) {
    return this.memories.update(userId, memoryId, dto.content);
  }

  @Post(':memoryId/confirm')
  @ApiOperation({ summary: 'Confirmar un dato propuesto por el agente' })
  @ApiOkResponse({ type: AiMemoryDto })
  @ApiNotFoundResponse({ description: 'Memoria no encontrada' })
  confirm(
    @CurrentUser('sub') userId: string,
    @Param('memoryId') memoryId: string,
  ) {
    return this.memories.confirm(userId, memoryId);
  }

  @Post(':memoryId/discard')
  @ApiOperation({ summary: 'Descartar un dato propuesto por el agente' })
  @ApiNoContentResponse({ description: 'Propuesta descartada' })
  @ApiNotFoundResponse({ description: 'Memoria no encontrada' })
  async discard(
    @CurrentUser('sub') userId: string,
    @Param('memoryId') memoryId: string,
  ): Promise<void> {
    await this.memories.discard(userId, memoryId);
  }

  @Delete(':memoryId')
  @ApiOperation({ summary: 'Borrar un dato recordado' })
  @ApiNoContentResponse({ description: 'Dato borrado' })
  @ApiNotFoundResponse({ description: 'Memoria no encontrada' })
  async remove(
    @CurrentUser('sub') userId: string,
    @Param('memoryId') memoryId: string,
  ): Promise<void> {
    await this.memories.remove(userId, memoryId);
  }
}
