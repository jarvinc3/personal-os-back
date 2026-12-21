import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  Validate,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { CursorQueryDto } from '@personal-os/core';
import {
  FIN_TRANSACTION_STATUSES,
  FIN_TRANSACTION_TYPES,
  type FinTransactionStatusValue,
  type FinTransactionTypeValue,
} from '../../../shared/domain/transaction-status';

@ValidatorConstraint({ name: 'amountRange', async: false })
class AmountRangeConstraint implements ValidatorConstraintInterface {
  validate(_: unknown, args: ValidationArguments) {
    const query = args.object as { amountMin?: number; amountMax?: number };
    if (
      typeof query.amountMin !== 'number' ||
      typeof query.amountMax !== 'number' ||
      !Number.isFinite(query.amountMin) ||
      !Number.isFinite(query.amountMax)
    ) {
      return true;
    }
    return query.amountMin <= query.amountMax;
  }

  defaultMessage() {
    return 'amountMin no puede ser mayor que amountMax';
  }
}

export class ListTransactionsQueryDto extends CursorQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  transferGroupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  accountId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  cardId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  merchantId?: string;

  @ApiPropertyOptional({ enum: FIN_TRANSACTION_TYPES })
  @IsOptional()
  @IsEnum(FIN_TRANSACTION_TYPES)
  type?: FinTransactionTypeValue;

  @ApiPropertyOptional({ enum: FIN_TRANSACTION_STATUSES })
  @IsOptional()
  @IsEnum(FIN_TRANSACTION_STATUSES)
  status?: FinTransactionStatusValue;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => String)
  @IsString()
  search?: string;

  @ApiPropertyOptional({ minimum: 0, example: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amountMin?: number;

  @ApiPropertyOptional({ minimum: 0, example: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amountMax?: number;

  @Validate(AmountRangeConstraint)
  private readonly _amountRange?: never;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeAdjustments?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  groupOperations?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  possibleDuplicates?: boolean;
}
