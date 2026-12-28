import { ConflictException } from '@nestjs/common';
import {
  ACCOUNT_HAS_GOAL_MONEY,
  ACCOUNT_HAS_GOAL_MONEY_MESSAGE,
} from '../domain/savings-goal';

/** A cuenta with earmarked money cannot be archived or deleted. */
export function assertNoAccountGoalMoney(hasGoalMoney: boolean): void {
  if (!hasGoalMoney) {
    return;
  }
  throw new ConflictException({
    code: ACCOUNT_HAS_GOAL_MONEY,
    message: ACCOUNT_HAS_GOAL_MONEY_MESSAGE,
  });
}
