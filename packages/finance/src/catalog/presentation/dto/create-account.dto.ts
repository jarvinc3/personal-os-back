import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Validate,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import {
  CurrencyField,
  OptionalAccountNumberField,
  OptionalColorField,
} from '../../../shared/presentation/validation.decorators';

const accountTypes = ['CHECKING', 'SAVINGS', 'CASH', 'INVESTMENT'] as const;

@ValidatorConstraint({ name: 'accountInstitutionByType', async: false })
class AccountInstitutionByTypeConstraint implements ValidatorConstraintInterface {
  validate(_: unknown, args: ValidationArguments) {
    const obj = args.object as CreateAccountDto;
    if (!obj.type) {
      return true;
    }
    if (obj.type === 'CASH') {
      return true;
    }
    return (
      typeof obj.institutionId === 'string' && obj.institutionId.length > 0
    );
  }

  defaultMessage() {
    return 'CHECKING, SAVINGS, and INVESTMENT accounts require institutionId';
  }
}

@ValidatorConstraint({ name: 'accountNumberByType', async: false })
class AccountNumberByTypeConstraint implements ValidatorConstraintInterface {
  validate(_: unknown, args: ValidationArguments) {
    const obj = args.object as CreateAccountDto;
    if (obj.type === 'CASH') {
      return !obj.accountNumber && !obj.accountNumberLast4;
    }
    const full = obj.accountNumber;
    const last4 = obj.accountNumberLast4;
    if (!full || !last4) {
      return true;
    }
    return full.endsWith(last4);
  }

  defaultMessage(args: ValidationArguments) {
    const obj = args.object as CreateAccountDto;
    if (obj.type === 'CASH') {
      return 'CASH accounts must not set accountNumber or accountNumberLast4';
    }
    return 'accountNumberLast4 must match the end of accountNumber';
  }
}

export class CreateAccountDto {
  @ApiPropertyOptional({
    description:
      'Required for CHECKING, SAVINGS, and INVESTMENT. Optional for CASH.',
  })
  @IsOptional()
  @IsUUID()
  institutionId?: string;

  @ApiProperty()
  @IsString()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ enum: accountTypes })
  @IsEnum(accountTypes)
  type!: (typeof accountTypes)[number];

  @Validate(AccountInstitutionByTypeConstraint)
  private readonly _institutionByType?: never;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description:
      'Full account number (4 to 34 digits) encrypted at rest. Optional for INVESTMENT accounts and for accounts in digital_wallet institutions; CHECKING and SAVINGS in other institutions require accountNumber or accountNumberLast4. Send null to clear the stored full number; accountNumberLast4 is kept unless also cleared.',
    example: '001122335678',
  })
  @OptionalAccountNumberField()
  accountNumber?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description:
      'Last four digits used when the full number is unavailable. Optional for INVESTMENT accounts and for accounts in digital_wallet institutions; CHECKING and SAVINGS in other institutions require accountNumber or accountNumberLast4. Must match accountNumber when both are supplied. Send null on update to clear the account number (also clears the full number).',
    example: '5678',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}$/, { message: 'accountNumberLast4 must be 4 digits' })
  accountNumberLast4?: string | null;

  @Validate(AccountNumberByTypeConstraint)
  private readonly _accountNumberByType?: never;

  @ApiPropertyOptional({ default: 'DOP', example: 'DOP' })
  @CurrencyField()
  currency?: string;

  @ApiPropertyOptional()
  @OptionalColorField()
  color?: string;

  @ApiPropertyOptional({
    description:
      'When true, this account is the fallback ledger target for imported movements from this institution that have no account digits.',
  })
  @IsOptional()
  @IsBoolean()
  isDefaultForInstitution?: boolean;
}
