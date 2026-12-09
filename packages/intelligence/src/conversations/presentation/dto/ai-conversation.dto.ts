import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  ValidateNested,
  IsUUID,
  IsIn,
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';
import type { AiActionPolicy } from '@personal-os/contracts';
import { AI_ENTITY_OPTION_TYPES } from '@personal-os/contracts';
import { AI_INVOCATION_ENTITY_TYPES } from '@personal-os/core';
import type { AiInvocationEntityRefType } from '@personal-os/core';
import {
  AI_BUDGET_USAGE_STATE,
  type AiBudgetUsageState,
} from '../../application/ai-budget';
import {
  AI_QUESTION_KINDS,
  AI_QUESTION_STATUSES,
} from '../../application/ai-question-rules';
import {
  AI_ACTION_ORIGINS,
  type AiActionOrigin,
} from '../../../actions/application/ai-action-origin';
import {
  AI_ACTION_EMAIL_SOURCE_DESCRIPTION,
  AiActionEmailSourceDto,
  AiActionPreviewDto,
} from '../../../actions/presentation/ai-actions.dto';

export class AiInvocationEntityRefDto {
  @ApiProperty({ enum: AI_INVOCATION_ENTITY_TYPES })
  @IsIn(AI_INVOCATION_ENTITY_TYPES)
  @IsString()
  @Length(1, 80)
  type!: AiInvocationEntityRefType;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id!: string;
}

export class AiInvocationContextDto {
  @ApiProperty({ example: '/finance/products/transactions' })
  @IsString()
  @Length(1, 300)
  route!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 120)
  view?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 120)
  sheet?: string;

  @ApiPropertyOptional({ type: () => AiInvocationEntityRefDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AiInvocationEntityRefDto)
  entityRef?: AiInvocationEntityRefDto;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @IsOptional()
  @IsObject()
  filters?: Record<string, unknown>;
}

export class SendAiConversationMessageDto {
  @ApiProperty({ example: '¿Cuánto gasté este mes?' })
  @IsString()
  @Length(1, 4000)
  @Matches(/\S/)
  content!: string;

  @ApiPropertyOptional({
    description:
      'Identidad del turno para reintentar sin duplicar el mensaje del usuario',
  })
  @IsOptional()
  @IsUUID()
  clientMessageId?: string;

  @ApiPropertyOptional({
    description: 'Responde text/event-stream con los eventos del turno',
  })
  @IsOptional()
  @IsBoolean()
  stream?: boolean;

  @ApiPropertyOptional({ type: () => AiInvocationContextDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AiInvocationContextDto)
  context?: AiInvocationContextDto;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Pregunta del turno anterior a la que responde este mensaje; el valor elegido o escrito va en `content`',
  })
  @IsOptional()
  @IsUUID()
  answerToQuestionId?: string;
}

export class CreateAiConversationDto {
  @ApiPropertyOptional({ type: () => AiInvocationContextDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AiInvocationContextDto)
  context?: AiInvocationContextDto;
}

export class AiConversationToolCallDto {
  @ApiProperty()
  callId!: string;

  @ApiProperty()
  capabilityId!: string;

  @ApiProperty({ enum: ['READ', 'WRITE'] })
  effect!: 'READ' | 'WRITE';

  @ApiProperty({ description: 'Etiqueta en español ya redactada' })
  label!: string;

  @ApiProperty()
  ok!: boolean;

  @ApiPropertyOptional({
    description: 'Acción propuesta por la llamada, si creó una',
  })
  actionId?: string;
}

export class AiMemoryProposalDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  content!: string;
}

export class AiQuestionOptionDto {
  @ApiProperty({ description: 'Lo que vuelve en la respuesta' })
  value!: string;

  @ApiProperty({ description: 'Lo que el usuario lee' })
  label!: string;
}

export class AiConversationQuestionDto {
  @ApiProperty({ description: 'Identidad de la pregunta para responderla' })
  id!: string;

  @ApiProperty()
  prompt!: string;

  @ApiProperty({ description: 'Dato que falta, en camelCase' })
  field!: string;

  @ApiProperty({ enum: AI_QUESTION_KINDS })
  kind!: string;

  @ApiPropertyOptional({
    enum: AI_ENTITY_OPTION_TYPES,
    description: 'Tipo de entidad del usuario que se elige',
  })
  entityType?: string;

  @ApiPropertyOptional({
    type: () => [AiQuestionOptionDto],
    description: 'Opciones del propio usuario; nunca datos sensibles',
  })
  options?: AiQuestionOptionDto[];

  @ApiProperty({ description: 'Si además se puede escribir la respuesta' })
  allowFreeText!: boolean;

  @ApiProperty({ enum: AI_QUESTION_STATUSES })
  status!: string;

  @ApiPropertyOptional({ description: 'Valor elegido o escrito' })
  answer?: string;
}

export class AiConversationMessageDto {
  @ApiProperty({ enum: ['user', 'assistant'] })
  role!: 'user' | 'assistant';

  @ApiProperty()
  content!: string;

  @ApiProperty()
  createdAt!: Date;

  @ApiPropertyOptional({
    type: () => [AiConversationActionDto],
    description:
      'Propuestas del agente creadas durante ese turno, con su estado vigente',
  })
  actions?: AiConversationActionDto[];

  @ApiPropertyOptional({
    type: () => [AiConversationToolCallDto],
    description:
      'Herramientas que usó el agente en ese turno, con etiqueta y resultado redactados',
  })
  toolCalls?: AiConversationToolCallDto[];

  @ApiPropertyOptional({
    type: () => AiMemoryProposalDto,
    description: 'Dato que el agente propuso recordar en ese turno',
  })
  memoryProposal?: AiMemoryProposalDto;

  @ApiPropertyOptional({
    type: () => AiConversationQuestionDto,
    description:
      'Pregunta que el agente hizo en ese turno, con su estado y la respuesta si la hubo',
  })
  question?: AiConversationQuestionDto;
}

export class AiConversationSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  messageCount!: number;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}

export class AiConversationPageDto {
  @ApiProperty({ type: () => [AiConversationSummaryDto] })
  items!: AiConversationSummaryDto[];

  @ApiProperty({ nullable: true, type: String })
  nextCursor!: string | null;

  @ApiProperty()
  hasMore!: boolean;
}

export class AiConversationDetailDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiPropertyOptional({ type: () => AiInvocationContextDto, nullable: true })
  context!: AiInvocationContextDto | null;

  @ApiProperty({ type: [AiConversationMessageDto] })
  messages!: AiConversationMessageDto[];

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}

export class LatestAiConversationQueryDto {
  @ApiProperty({ description: 'SHA-256 hex de la clave de contexto canónica' })
  @IsString()
  @Matches(/^[a-f0-9]{64}$/i)
  context!: string;
}

export class AiConversationLatestDto {
  @ApiProperty({ type: () => AiConversationDetailDto, nullable: true })
  conversation!: AiConversationDetailDto | null;
}

export class AiBudgetUsageDto {
  @ApiProperty({
    description: 'Porcentaje usado del presupuesto diario, de 0 a 100',
    minimum: 0,
    maximum: 100,
  })
  usedPercent!: number;

  @ApiProperty({
    description: 'Porcentaje restante del presupuesto diario, de 0 a 100',
    minimum: 0,
    maximum: 100,
  })
  remainingPercent!: number;

  @ApiProperty({
    enum: Object.values(AI_BUDGET_USAGE_STATE),
    description: 'Estado del uso diario del presupuesto',
  })
  state!: AiBudgetUsageState;

  @ApiProperty({
    format: 'date-time',
    description: 'Inicio del siguiente día en la zona del perfil',
  })
  resetAt!: string;
}

export class AiConversationAnswerDto {
  @ApiProperty()
  conversationId!: string;

  @ApiProperty()
  answer!: string;

  @ApiProperty()
  provider!: string;

  @ApiProperty()
  model!: string;

  @ApiProperty({
    type: () => AiBudgetUsageDto,
    description: 'Uso del presupuesto diario de IA después del turno',
  })
  usage!: AiBudgetUsageDto;

  @ApiPropertyOptional({ type: () => [AiConversationActionDto] })
  actions?: AiConversationActionDto[];

  @ApiPropertyOptional({
    type: () => AiMemoryProposalDto,
    description: 'Dato que el agente propuso recordar en ese turno',
  })
  memoryProposal?: AiMemoryProposalDto;

  @ApiPropertyOptional({
    type: () => AiConversationQuestionDto,
    description:
      'Pregunta que espera la respuesta: el turno terminó sin llamar de nuevo al modelo',
  })
  question?: AiConversationQuestionDto;
}

export class AiConversationActionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  actionType!: string;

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

  @ApiProperty()
  targetModule!: string;

  @ApiProperty({ enum: ['AUTO_ALLOWED', 'CONFIRM_REQUIRED', 'FORBIDDEN'] })
  policy!: AiActionPolicy;

  @ApiProperty({
    enum: ['PENDING', 'RUNNING', 'SUCCESS', 'FAILED', 'CANCELLED'],
  })
  status!: string;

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
    ],
  })
  outcome!: string;

  @ApiProperty({ type: 'object', additionalProperties: true })
  payload!: Record<string, unknown>;

  @ApiProperty({
    type: () => AiActionPreviewDto,
    nullable: true,
    description:
      'Lo que la acción va a afectar; `null` si no declara vista previa',
  })
  preview!: AiActionPreviewDto | null;

  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true })
  result!: Record<string, unknown> | null;

  @ApiProperty()
  createdAt!: Date;
}

export class AiConversationCreatedDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}
