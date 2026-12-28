import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import {
  SAVINGS_GOAL_MODES,
  type SavingsGoalMode,
} from '../../../shared/domain/savings-goal';
import { CurrencyField } from '../../../shared/presentation/validation.decorators';

export class CreateSavingsGoalDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiProperty()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  targetAmount!: number;

  @ApiProperty({
    description:
      'Cuenta que respalda la meta. En DEDICATED debe ser INVESTMENT o SAVINGS y no tener otra meta.',
  })
  @IsUUID()
  accountId!: string;

  @ApiPropertyOptional({
    enum: SAVINGS_GOAL_MODES,
    default: 'EARMARK',
    description:
      'EARMARK aparta saldo dentro de una cuenta compartida. DEDICATED activa la cuenta INVESTMENT o SAVINGS como meta dedicada 1:1: su progreso es el saldo de la cuenta y no admite aportes manuales.',
  })
  @IsOptional()
  @IsEnum(SAVINGS_GOAL_MODES)
  mode?: SavingsGoalMode;

  @ApiPropertyOptional({ default: 'DOP', example: 'DOP' })
  @CurrencyField()
  currency?: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @IsDateString()
  targetDate?: string | null;

  @ApiPropertyOptional({
    description:
      'Saldo inicial solo para EARMARK. En DEDICATED se ignora: el progreso es el saldo actual de la cuenta.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  currentAmount?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  spendReducesProgress?: boolean;
}
