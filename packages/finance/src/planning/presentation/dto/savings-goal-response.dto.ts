import { ApiProperty } from '@nestjs/swagger';
import { INVESTMENT_ADJUSTMENT_KINDS } from '../../../shared/domain/investment-adjustment';
import { SAVINGS_GOAL_MODES } from '../../../shared/domain/savings-goal';

const ALLOCATION_KINDS = [
  'CONTRIBUTION',
  'WITHDRAWAL',
  ...INVESTMENT_ADJUSTMENT_KINDS,
] as const;

export class SavingsGoalResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  userId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ nullable: true, type: String })
  description!: string | null;

  @ApiProperty({ example: '1500.00' })
  targetAmount!: string;

  @ApiProperty({
    example: '1500.00',
    description:
      'En EARMARK es la suma de las asignaciones. En DEDICATED es el saldo actual de la cuenta vinculada.',
  })
  currentAmount!: string;

  @ApiProperty({ example: 'DOP' })
  currency!: string;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  targetDate!: string | null;

  @ApiProperty({ nullable: true, type: String })
  icon!: string | null;

  @ApiProperty({ nullable: true, type: String })
  color!: string | null;

  @ApiProperty({ nullable: true, type: String })
  accountId!: string | null;

  @ApiProperty({ enum: SAVINGS_GOAL_MODES })
  mode!: string;

  @ApiProperty()
  spendReducesProgress!: boolean;

  @ApiProperty()
  isCompleted!: boolean;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  completedAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class SavingsGoalPageResponseDto {
  @ApiProperty({ type: () => [SavingsGoalResponseDto] })
  items!: SavingsGoalResponseDto[];

  @ApiProperty({ nullable: true, type: String })
  nextCursor!: string | null;

  @ApiProperty()
  hasMore!: boolean;
}

export class SavingsGoalContributionResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  goalId!: string;

  @ApiProperty({ example: '1500.00' })
  amount!: string;

  @ApiProperty({ format: 'date-time' })
  contributedAt!: string;

  @ApiProperty({ nullable: true, type: String })
  accountId!: string | null;

  @ApiProperty({ nullable: true, type: String })
  destinationAccountId!: string | null;

  @ApiProperty({ nullable: true, type: String })
  transactionId!: string | null;

  @ApiProperty({
    enum: ALLOCATION_KINDS,
    description:
      'En una meta EARMARK es CONTRIBUTION o WITHDRAWAL. En una meta DEDICATED, RETURN es rendimiento y LOSS es pérdida.',
  })
  kind!: string;

  @ApiProperty({ nullable: true, type: String })
  transferGroupId!: string | null;

  @ApiProperty({ nullable: true, type: String })
  notes!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class SavingsGoalContributionPageResponseDto {
  @ApiProperty({ type: () => [SavingsGoalContributionResponseDto] })
  items!: SavingsGoalContributionResponseDto[];

  @ApiProperty({ nullable: true, type: String })
  nextCursor!: string | null;

  @ApiProperty()
  hasMore!: boolean;
}
