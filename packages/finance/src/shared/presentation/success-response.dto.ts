import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SuccessResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;
}

export class DeleteResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiPropertyOptional({
    description:
      'Id para deshacer el borrado; falta cuando se pidió `permanent=true`.',
  })
  undoId?: string;
}
