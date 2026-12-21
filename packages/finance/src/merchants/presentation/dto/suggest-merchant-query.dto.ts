import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { MERCHANT_KIND, type MerchantKind } from '../../domain/merchant-kind';

export class SuggestMerchantQueryDto {
  @ApiPropertyOptional({ description: 'Raw merchant text typed by the user' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  merchant?: string;

  @ApiPropertyOptional({ enum: Object.values(MERCHANT_KIND) })
  @IsOptional()
  @IsEnum(MERCHANT_KIND)
  kind?: MerchantKind;
}
