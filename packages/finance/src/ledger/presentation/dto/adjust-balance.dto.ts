import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsUUID } from 'class-validator';
import {
  INVESTMENT_ADJUSTMENT_KINDS,
  type InvestmentAdjustmentKind,
} from '../../../shared/domain/investment-adjustment';
import { CurrencyField } from '../../../shared/presentation/validation.decorators';

export class AdjustBalanceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  accountId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  cardId?: string;

  @ApiPropertyOptional({ example: 'DOP' })
  @CurrencyField()
  currency?: string;

  @ApiProperty({ description: 'Target balance after the adjustment' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  balance!: number;

  @ApiPropertyOptional({
    enum: INVESTMENT_ADJUSTMENT_KINDS,
    description:
      'Marca la diferencia como rendimiento (RETURN) o pérdida (LOSS). Solo en cuentas INVESTMENT; sin este campo es una corrección.',
  })
  @IsOptional()
  @IsIn(INVESTMENT_ADJUSTMENT_KINDS)
  kind?: InvestmentAdjustmentKind;
}
