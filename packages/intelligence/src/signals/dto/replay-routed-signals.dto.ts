import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  AI_SIGNAL_REPLAY_DEFAULT_BATCH_SIZE,
  AI_SIGNAL_REPLAY_MAX_BATCH_SIZE,
} from '../ai-signal-replay.types';

/** Filtros del replay administrativo de señales `ai.signal.routed` atascadas. */
export class ReplayRoutedSignalsDto {
  @ApiPropertyOptional({
    default: true,
    description:
      'Con true no escribe: solo cuenta eventos DEAD y señales ROUTED que se recuperarían',
  })
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean = true;

  @ApiPropertyOptional({
    description: 'Limita el replay a las señales de este usuario',
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  userId?: string;

  @ApiPropertyOptional({
    description:
      'Primer instante UTC de detección de la señal (ISO 8601); inclusivo',
    example: '2026-11-01T00:00:00.000Z',
  })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({
    description:
      'Último instante UTC de detección de la señal (ISO 8601); inclusivo',
    example: '2026-11-30T23:59:59.999Z',
  })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({
    type: Number,
    default: AI_SIGNAL_REPLAY_DEFAULT_BATCH_SIZE,
    minimum: 1,
    maximum: AI_SIGNAL_REPLAY_MAX_BATCH_SIZE,
    description:
      'Señales por corrida cuando se selecciona por usuario y fechas. Se ignora si vienen signalIds',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(AI_SIGNAL_REPLAY_MAX_BATCH_SIZE)
  limit?: number = AI_SIGNAL_REPLAY_DEFAULT_BATCH_SIZE;

  @ApiPropertyOptional({
    type: [String],
    maxItems: AI_SIGNAL_REPLAY_MAX_BATCH_SIZE,
    description:
      'Lote explícito de señalIds para repetir o verificar un replay; admite señales ya consumidas para informarlas como duplicadas',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(AI_SIGNAL_REPLAY_MAX_BATCH_SIZE)
  @IsString({ each: true })
  @MaxLength(512, { each: true })
  signalIds?: string[];
}
