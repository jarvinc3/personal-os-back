import type { AiActionPolicy } from '@personal-os/contracts';
import type { AiActionStatus } from '@personal-os/database';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, Matches } from 'class-validator';

export class ViewSuggestionsQueryDto {
  @ApiProperty({
    description: 'Ruta de la vista; la clave no incluye filtros ni entidad',
    example: '/finance/transactions',
  })
  @IsString()
  @Length(1, 300)
  @Matches(/^\//)
  route!: string;

  @ApiPropertyOptional({
    description: 'Vista dentro de la ruta',
    example: 'transactions',
  })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  view?: string;

  @ApiPropertyOptional({
    description: 'Sheet abierto sobre la ruta',
    example: 'filters',
  })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  sheet?: string;
}

export class ViewSuggestionActionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  actionType!: string;

  @ApiProperty()
  targetModule!: string;

  @ApiProperty({ enum: ['AUTO_ALLOWED', 'CONFIRM_REQUIRED', 'FORBIDDEN'] })
  policy!: AiActionPolicy;

  @ApiProperty({
    enum: ['PENDING', 'RUNNING', 'SUCCESS', 'FAILED', 'CANCELLED'],
  })
  status!: AiActionStatus;

  @ApiProperty({ type: Object })
  payload!: Record<string, unknown>;
}

export const VIEW_SUGGESTION_BADGE_KINDS = [
  'budget_usage',
  'budget_limit',
] as const;

export class ViewSuggestionBadgeDto {
  @ApiProperty({
    enum: VIEW_SUGGESTION_BADGE_KINDS,
    description: 'Dato del badge: uso de la categoría o su tope vigente',
  })
  kind!: (typeof VIEW_SUGGESTION_BADGE_KINDS)[number];

  @ApiProperty({ example: 'Alimentación' })
  categoryName!: string;

  @ApiProperty({ example: 117 })
  percentUsed!: number;

  @ApiProperty({ example: '6500.00' })
  limit!: string;

  @ApiProperty({ example: 'DOP' })
  currency!: string;
}

export class ViewSuggestionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  label!: string;

  @ApiProperty()
  prompt!: string;

  @ApiPropertyOptional({
    type: () => ViewSuggestionBadgeDto,
    nullable: true,
    description:
      'Dato real del badge; ausente en las sugerencias generadas por el modelo',
  })
  badge?: ViewSuggestionBadgeDto | null;

  @ApiPropertyOptional({
    type: () => ViewSuggestionActionDto,
    nullable: true,
    description:
      'Propuesta confirmable que ejecuta el chip al elegirla; en Planificación la trae el chip del tope y las demás van null',
  })
  action!: ViewSuggestionActionDto | null;
}

export class ViewSuggestionsListDto {
  @ApiProperty({ type: [ViewSuggestionDto] })
  suggestions!: ViewSuggestionDto[];
}

export class ViewSuggestionDismissedDto {
  @ApiProperty()
  dismissed!: boolean;
}
