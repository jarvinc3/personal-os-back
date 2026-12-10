import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AiCostReportService } from '../application/ai-cost-report.service';
import { AiCostReportDto, AiCostReportQueryDto } from './ai-cost-report.dto';
import { Roles } from '../../roles/ai-role.decorator';

@ApiTags('intelligence')
@ApiBearerAuth('access-token')
@Controller('intelligence/admin/ai-costs')
export class AiCostReportController {
  constructor(private readonly report: AiCostReportService) {}

  @Get()
  @Roles('ADMIN')
  @ApiOperation({
    summary: 'Costo de IA por usuario, tarea y conversación (solo ADMIN)',
  })
  @ApiOkResponse({ type: AiCostReportDto })
  @ApiBadRequestResponse({
    description: 'Rango inválido o fuera de la retención de 90 días',
  })
  @ApiForbiddenResponse({ description: 'El usuario no tiene rol ADMIN' })
  get(@Query() query: AiCostReportQueryDto) {
    return this.report.getReport(query);
  }
}
