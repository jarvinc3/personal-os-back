import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { CursorQueryDto } from '@personal-os/core';
import { MERCHANT_KIND, type MerchantKind } from '../../domain/merchant-kind';

export class ListMerchantsQueryDto extends CursorQueryDto {
  @ApiPropertyOptional({ enum: Object.values(MERCHANT_KIND) })
  @IsOptional()
  @IsEnum(MERCHANT_KIND)
  kind?: MerchantKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ description: 'Start of the spend window (ISO date)' })
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @ApiPropertyOptional({ description: 'End of the spend window (ISO date)' })
  @IsOptional()
  @IsDateString()
  dateTo?: string;
}
