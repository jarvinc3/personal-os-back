import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { MAX_MEMORY_CHARS } from '../ai-memory-rules';
import type { AiMemoryStatus } from '../ai-memories.service';

const MEMORY_STATUSES = ['PENDING', 'CONFIRMED'] as const;

export class ListAiMemoriesQueryDto {
  @ApiPropertyOptional({ description: 'Módulo del dato; vacío = general' })
  @IsOptional()
  @IsString()
  moduleSlug?: string;

  @ApiPropertyOptional({ enum: MEMORY_STATUSES })
  @IsOptional()
  @IsIn(MEMORY_STATUSES)
  status?: AiMemoryStatus;
}

export class UpdateAiMemoryDto {
  @ApiProperty({ maxLength: MAX_MEMORY_CHARS })
  @IsString()
  @MaxLength(MAX_MEMORY_CHARS)
  content!: string;
}

export class AiMemoryDto {
  @ApiProperty()
  id!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Vacío = general',
  })
  moduleSlug!: string | null;

  @ApiProperty()
  content!: string;

  @ApiProperty()
  confirmed!: boolean;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  lastUsedAt!: string | null;

  @ApiProperty({
    description:
      'Sin usar durante 6 meses o más; la memoria sigue activa, la marca es informativa',
  })
  unused!: boolean;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;
}
