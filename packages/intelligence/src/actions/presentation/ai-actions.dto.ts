import { ApiProperty } from '@nestjs/swagger';
import type { AiActionPolicy } from '@personal-os/contracts';

export class AiActionDto {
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
  status!: string;

  @ApiProperty({
    enum: [
      'PENDING_CONFIRMATION',
      'EXECUTED',
      'ALREADY_EXECUTED',
      'ALREADY_CLAIMED',
      'FORBIDDEN',
      'FAILED',
      'CANCELLED',
      'UNDONE',
    ],
    description: 'Estado de la acción; `UNDONE` cuando ya se deshizo.',
  })
  outcome!: string;

  @ApiProperty({
    description: 'Texto legible y ya armado por el back',
    example: 'Tope de Comida 6,500 → 8,000',
  })
  title!: string;

  @ApiProperty({ type: 'object', additionalProperties: true })
  payload!: Record<string, unknown>;

  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true })
  result!: Record<string, unknown> | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ nullable: true })
  executedAt!: Date | null;

  @ApiProperty({ nullable: true })
  conversationId!: string | null;

  @ApiProperty({ nullable: true })
  actionVersion!: number | null;

  @ApiProperty({ nullable: true })
  confirmedAt!: Date | null;

  @ApiProperty({ nullable: true })
  cancelledAt!: Date | null;

  @ApiProperty({ nullable: true })
  undoneAt!: Date | null;

  @ApiProperty({
    description:
      'Si la acción se puede deshacer ahora mismo; lo decide el back, no el cliente',
  })
  undoable!: boolean;

  @ApiProperty({
    nullable: true,
    enum: [
      'UNDO_ALREADY_DONE',
      'UNDO_NOT_APPLIED',
      'UNDO_CAPABILITY_MISSING',
      'UNDO_IRREVERSIBLE',
      'UNDO_WINDOW_EXPIRED',
      'UNDO_TARGET_CHANGED',
      'UNDO_TARGET_MISSING',
      'UNDO_CHECK_FAILED',
    ],
    description: 'Motivo tipado cuando no se puede deshacer',
  })
  undoBlockedCode!: string | null;

  @ApiProperty({
    nullable: true,
    description: 'El mismo motivo en español, para deshabilitar y explicar',
  })
  undoBlockedReason!: string | null;
}

export class AiActionResultDto {
  @ApiProperty({
    enum: [
      'PENDING_CONFIRMATION',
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
