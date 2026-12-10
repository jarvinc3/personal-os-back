import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CursorQueryDto } from '@personal-os/core';
import type { AiActionPolicy } from '@personal-os/contracts';
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  AI_ACTION_LIST_STATES,
  type AiActionListState,
} from '../application/ai-action-list';
import {
  AI_ACTION_ORIGINS,
  type AiActionOrigin,
} from '../application/ai-action-origin';

const ACTION_STATUSES = [
  'PENDING',
  'RUNNING',
  'SUCCESS',
  'FAILED',
  'CANCELLED',
] as const;

const ACTION_OUTCOMES = [
  'PENDING_CONFIRMATION',
  'PREVIEW_CHANGED',
  'EXECUTED',
  'ALREADY_EXECUTED',
  'ALREADY_CLAIMED',
  'FORBIDDEN',
  'FAILED',
  'CANCELLED',
  'UNDONE',
] as const;

const UNDO_BLOCKED_CODES = [
  'UNDO_ALREADY_DONE',
  'UNDO_NOT_APPLIED',
  'UNDO_CAPABILITY_MISSING',
  'UNDO_IRREVERSIBLE',
  'UNDO_WINDOW_EXPIRED',
  'UNDO_TARGET_CHANGED',
  'UNDO_TARGET_MISSING',
  'UNDO_CHECK_FAILED',
] as const;

export const AI_ACTION_EMAIL_SOURCE_DESCRIPTION =
  'Correo de origen con asunto, remitente, fecha y enlace; `null` si no viene de uno. Si el correo ya no existe, el objeto trae los cuatro campos en `null`';

export class ListAiActionsQueryDto extends CursorQueryDto {
  @ApiPropertyOptional({
    description: 'Módulo que cambió (targetModule)',
    example: 'finance',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  module?: string;

  @ApiPropertyOptional({
    enum: AI_ACTION_LIST_STATES,
    description: 'Estado del historial',
  })
  @IsOptional()
  @IsIn(AI_ACTION_LIST_STATES)
  state?: AiActionListState;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Desde, inclusive (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Hasta, inclusive (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  to?: string;
}

export class AiActionEmailSourceDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Asunto del correo de origen',
  })
  subject!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Remitente del correo de origen',
  })
  sender!: string | null;

  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'Fecha del correo de origen',
  })
  receivedAt!: Date | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Enlace a la vista del correo en la web',
  })
  link!: string | null;
}

export class AiActionPreviewExampleDto {
  @ApiProperty({ description: 'Texto del registro afectado' })
  label!: string;

  @ApiPropertyOptional({
    description: 'El dato que lo acompaña: monto, cuenta o fecha',
  })
  detail?: string;
}

export class AiActionPreviewDto {
  @ApiProperty({
    description: 'Qué se va a tocar, en una línea y en español',
    example: 'Se borra la cuenta Ahorro y sus 142 movimientos',
  })
  summary!: string;

  @ApiProperty({ description: 'Cuántos registros afecta en total' })
  total!: number;

  @ApiProperty({
    type: () => [AiActionPreviewExampleDto],
    description: 'Los primeros registros afectados, hasta diez',
  })
  examples!: readonly AiActionPreviewExampleDto[];

  @ApiProperty({
    type: [String],
    description: 'Avisos que el usuario debe leer antes de confirmar',
  })
  warnings!: readonly string[];
}

export class AiActionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  actionType!: string;

  @ApiProperty()
  targetModule!: string;

  @ApiProperty({ enum: ['AUTO_ALLOWED', 'CONFIRM_REQUIRED', 'FORBIDDEN'] })
  policy!: AiActionPolicy;

  @ApiProperty({ enum: ACTION_STATUSES })
  status!: string;

  @ApiProperty({
    enum: ACTION_OUTCOMES,
    description: 'Estado de la acción; `UNDONE` cuando ya se deshizo.',
  })
  outcome!: string;

  @ApiProperty({
    description: 'Texto legible y ya armado por el back',
    example: 'Tope de Comida 6,500 → 8,000',
  })
  title!: string;

  @ApiProperty({
    enum: AI_ACTION_ORIGINS,
    description: 'De dónde salió: chat, sugerencia, correo u otro',
  })
  origin!: AiActionOrigin;

  @ApiProperty({
    type: () => AiActionEmailSourceDto,
    nullable: true,
    description: AI_ACTION_EMAIL_SOURCE_DESCRIPTION,
  })
  source!: AiActionEmailSourceDto | null;

  @ApiProperty({ type: 'object', additionalProperties: true })
  payload!: Record<string, unknown>;

  @ApiProperty({
    type: () => AiActionPreviewDto,
    nullable: true,
    description:
      'Lo que la acción va a afectar, calculado al proponerla y recalculado al confirmar; `null` si la acción no declara vista previa',
  })
  preview!: AiActionPreviewDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Proveedor de la llamada que propuso la acción; `null` si no se registró',
  })
  provider!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Modelo de la llamada que propuso la acción; `null` si no se registró',
  })
  model!: string | null;

  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true })
  result!: Record<string, unknown> | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ type: Date, nullable: true })
  executedAt!: Date | null;

  @ApiProperty({ type: String, nullable: true })
  conversationId!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  actionVersion!: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Grupo de pasos de una acción entre módulos; `null` si es una acción suelta',
  })
  groupId!: string | null;

  @ApiProperty({ type: Date, nullable: true })
  confirmedAt!: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  cancelledAt!: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  undoneAt!: Date | null;

  @ApiProperty({
    description:
      'Si la acción se puede deshacer ahora mismo; lo decide el back, no el cliente',
  })
  undoable!: boolean;

  @ApiProperty({
    nullable: true,
    enum: UNDO_BLOCKED_CODES,
    description: 'Motivo tipado cuando no se puede deshacer',
  })
  undoBlockedCode!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'El mismo motivo en español, para deshabilitar y explicar',
  })
  undoBlockedReason!: string | null;
}

export class AiActionListItemDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  actionType!: string;

  @ApiProperty()
  targetModule!: string;

  @ApiProperty({
    description:
      'Texto legible con antes y después, ya armado por el back; sin argumentos crudos',
    example: 'Tope de Comida 6,500 → 8,000',
  })
  title!: string;

  @ApiProperty({
    enum: AI_ACTION_ORIGINS,
    description: 'De dónde salió: chat, sugerencia, correo u otro',
  })
  origin!: AiActionOrigin;

  @ApiProperty({
    type: () => AiActionEmailSourceDto,
    nullable: true,
    description: AI_ACTION_EMAIL_SOURCE_DESCRIPTION,
  })
  source!: AiActionEmailSourceDto | null;

  @ApiProperty({ enum: ACTION_STATUSES })
  status!: string;

  @ApiProperty({
    enum: ACTION_OUTCOMES,
    description: 'Estado de la acción; `UNDONE` cuando ya se deshizo.',
  })
  outcome!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Proveedor de la llamada que propuso la acción; `null` si no se registró',
  })
  provider!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Modelo de la llamada que propuso la acción; `null` si no se registró',
  })
  model!: string | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ type: Date, nullable: true })
  executedAt!: Date | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Grupo de pasos de una acción entre módulos; `null` si es una acción suelta',
  })
  groupId!: string | null;

  @ApiProperty({
    description:
      'Si la acción se puede deshacer ahora mismo; lo decide el back, no el cliente',
  })
  undoable!: boolean;

  @ApiProperty({
    nullable: true,
    enum: UNDO_BLOCKED_CODES,
    description: 'Motivo tipado cuando no se puede deshacer',
  })
  undoBlockedCode!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'El mismo motivo en español, para deshabilitar y explicar',
  })
  undoBlockedReason!: string | null;
}

export class AiActionPageDto {
  @ApiProperty({ type: () => [AiActionListItemDto] })
  items!: AiActionListItemDto[];

  @ApiProperty({ nullable: true, type: String })
  nextCursor!: string | null;

  @ApiProperty()
  hasMore!: boolean;
}

export class AiActionResultDto {
  @ApiProperty({
    enum: [
      'PENDING_CONFIRMATION',
      'PREVIEW_CHANGED',
      'EXECUTED',
      'ALREADY_EXECUTED',
      'ALREADY_CLAIMED',
      'FORBIDDEN',
      'FAILED',
      'CANCELLED',
      'UNDONE',
      'ALREADY_UNDONE',
    ],
  })
  outcome!: string;

  @ApiProperty({ type: AiActionDto })
  action!: AiActionDto;
}
