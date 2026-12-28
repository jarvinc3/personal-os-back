import { ConflictException } from '@nestjs/common';
import { FinanceOwnershipService } from '../../shared/application/finance-ownership.service';
import { roundMoney } from '../../shared/domain/money';
import {
  EARMARK_EXCEEDS_BALANCE,
  EARMARK_EXCEEDS_BALANCE_MESSAGE,
} from '../../shared/domain/savings-goal';

type EarmarkedBalanceRepository = {
  sumEarmarkedByAccount(userId: string, accountId: string): Promise<number>;
};

type FreeBalanceDependencies = {
  ownership: FinanceOwnershipService;
  repo: EarmarkedBalanceRepository;
};

/** An account only lends the balance no other EARMARK goal has already claimed. */
export async function assertGoalFreeBalance(
  { ownership, repo }: FreeBalanceDependencies,
  input: { userId: string; accountId: string; amount: number },
): Promise<void> {
  const account = await ownership.assertAccountOwned(
    input.userId,
    input.accountId,
  );
  const earmarked = await repo.sumEarmarkedByAccount(
    input.userId,
    input.accountId,
  );
  if (roundMoney(earmarked + input.amount) > Number(account.balance) + 0.005) {
    throw new ConflictException({
      code: EARMARK_EXCEEDS_BALANCE,
      message: EARMARK_EXCEEDS_BALANCE_MESSAGE,
    });
  }
}
