import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  MAX_MERCHANT_ALIASES,
  MAX_MERCHANT_ALIAS_LENGTH,
} from '../../domain/merchant-aliases';
import { MERCHANT_KIND, type MerchantKind } from '../../domain/merchant-kind';

export class CreateMerchantDto {
  @ApiProperty({ maxLength: 120, example: 'Supermercado Nacional' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @ApiPropertyOptional({
    enum: Object.values(MERCHANT_KIND),
    default: MERCHANT_KIND.MERCHANT,
    description: 'Expense merchant or income origin',
  })
  @IsOptional()
  @IsEnum(MERCHANT_KIND)
  kind?: MerchantKind;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Brand domain from the logo search',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  domain?: string | null;

  @ApiPropertyOptional({
    type: [String],
    maxItems: MAX_MERCHANT_ALIASES,
    description: 'Other names the merchant appears with',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_MERCHANT_ALIASES)
  @IsString({ each: true })
  @MaxLength(MAX_MERCHANT_ALIAS_LENGTH, { each: true })
  aliases?: string[];
}
