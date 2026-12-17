import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AI_SIGNAL_REPLAY_STATUS_VALUES } from '../ai-signal-replay.types';

export class AiSignalReplayFiltersDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  userId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, format: 'date-time' })
  from!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, format: 'date-time' })
  to!: string | null;

  @ApiProperty()
  limit!: number;

  @ApiPropertyOptional({ type: [String], nullable: true })
  signalIds!: string[] | null;
}

export class AiSignalReplayCountsDto {
  @ApiProperty({
    description: 'Eventos ai.signal.routed DEAD asociados a las señales',
  })
  events!: number;

  @ApiProperty({
    description: 'Señales incluidas en la corrida (en dry-run, recuperables)',
  })
  signals!: number;

  @ApiProperty({ description: 'Resultado APPLIED del consumidor' })
  imported!: number;

  @ApiProperty({
    description: 'Resultado ALREADY_APPLIED o señal ya consumida',
  })
  duplicate!: number;

  @ApiProperty({ description: 'Resultado REVIEW_REQUIRED; no crea movimiento' })
  reviewRequired!: number;

  @ApiProperty({ description: 'Resultado REJECTED o señal no ruteable' })
  skipped!: number;

  @ApiProperty({ description: 'Señales que fallaron al reentregarse' })
  errors!: number;
}

export class AiSignalReplayItemDto {
  @ApiProperty()
  signalId!: string;

  @ApiProperty()
  userId!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Evento DEAD asociado (el primero si hubiera más de uno)',
  })
  eventId!: string | null;

  @ApiProperty({ enum: AI_SIGNAL_REPLAY_STATUS_VALUES })
  status!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  outcome!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  reason!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  transactionId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  error!: string | null;
}

export class AiSignalReplayResponseDto {
  @ApiProperty()
  dryRun!: boolean;

  @ApiProperty({ type: AiSignalReplayFiltersDto })
  filters!: AiSignalReplayFiltersDto;

  @ApiProperty({ type: AiSignalReplayCountsDto })
  counts!: AiSignalReplayCountsDto;

  @ApiProperty({ type: [AiSignalReplayItemDto] })
  results!: AiSignalReplayItemDto[];
}
