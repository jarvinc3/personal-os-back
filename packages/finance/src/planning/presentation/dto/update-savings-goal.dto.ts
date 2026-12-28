import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import {
  SAVINGS_GOAL_MODES,
  type SavingsGoalMode,
} from '../../../shared/domain/savings-goal';
import { CreateSavingsGoalDto } from './create-savings-goal.dto';

/**
 * The balance moves through contributions (EARMARK) or the account balance
 * (DEDICATED), so it is not editable here. The mode cannot change either; the
 * field is accepted only when it matches the current mode.
 */
export class UpdateSavingsGoalDto extends PartialType(
  OmitType(CreateSavingsGoalDto, ['currentAmount'] as const),
) {
  @ApiPropertyOptional({
    enum: SAVINGS_GOAL_MODES,
    description:
      'Debe coincidir con el modo actual. El modo no se cambia: para dedicar una cuenta crea una meta DEDICATED y para desactivarla elimínala.',
  })
  @IsOptional()
  @IsEnum(SAVINGS_GOAL_MODES)
  mode?: SavingsGoalMode;
}
