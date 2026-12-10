import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export class AiCostReportQueryDto {
  @ApiProperty({
    example: '2026-11-01',
    description: 'Primer día UTC, AAAA-MM-DD',
  })
  @IsString()
  @Matches(DATE_ONLY, { message: 'from must be YYYY-MM-DD' })
  from!: string;

  @ApiProperty({
    example: '2026-11-30',
    description: 'Último día UTC, AAAA-MM-DD',
  })
  @IsString()
  @Matches(DATE_ONLY, { message: 'to must be YYYY-MM-DD' })
  to!: string;
}

export class AiCostBucketDto {
  @ApiProperty({ example: 12 })
  calls!: number;

  @ApiProperty({ example: 2 })
  failedCalls!: number;

  @ApiProperty({ example: 1_200 })
  inputTokens!: number;

  @ApiProperty({ example: 300 })
  outputTokens!: number;

  @ApiProperty({
    example: 0.00042,
    description: 'Costo conocido; las llamadas sin costo no se estiman',
  })
  costUsd!: number;

  @ApiProperty({
    example: 1,
    description: 'Llamadas sin cost_usd; no suman al costo',
  })
  unknownCostCalls!: number;
}

export class AiCostUserDto extends AiCostBucketDto {
  @ApiProperty()
  userId!: string;

  @ApiProperty({ example: 0.000014 })
  averageDailyCostUsd!: number;
}

export class AiCostTaskDto extends AiCostBucketDto {
  @ApiProperty({ example: 'AI_CHAT' })
  task!: string;
}

export class AiCostConversationDto extends AiCostBucketDto {
  @ApiProperty()
  conversationId!: string;

  @ApiProperty()
  userId!: string;
}

export class AiCostTotalsDto extends AiCostBucketDto {
  @ApiProperty({ example: 0.000014 })
  averageDailyCostUsd!: number;

  @ApiProperty({
    example: 0.000007,
    description: 'Costo conocido por día y por usuario con llamadas',
  })
  averageDailyCostPerUserUsd!: number;
}

export class AiCostRangeDto {
  @ApiProperty({ example: '2026-11-01' })
  from!: string;

  @ApiProperty({ example: '2026-11-30' })
  to!: string;

  @ApiProperty({
    example: '2026-11-01',
    description: 'from pedido, antes de recortar por retención',
  })
  requestedFrom!: string;

  @ApiProperty({ example: 30 })
  days!: number;

  @ApiProperty({ example: 90 })
  retentionDays!: number;

  @ApiProperty({
    example: false,
    description: 'true cuando from se recortó a la retención',
  })
  truncated!: boolean;
}

export class AiCostReportDto {
  @ApiProperty({ type: AiCostRangeDto })
  range!: AiCostRangeDto;

  @ApiProperty({ type: AiCostTotalsDto })
  totals!: AiCostTotalsDto;

  @ApiProperty({ type: [AiCostUserDto] })
  byUser!: AiCostUserDto[];

  @ApiProperty({ type: [AiCostTaskDto] })
  byTask!: AiCostTaskDto[];

  @ApiProperty({ type: [AiCostConversationDto] })
  byConversation!: AiCostConversationDto[];
}
