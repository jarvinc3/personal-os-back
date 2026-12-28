import type { Prisma } from '@personal-os/database';
import {
  resolveDedicatedSavingsGoalProgress,
  resolveSavingsGoalProgress,
  type SavingsGoalProgress,
} from '../domain/savings-goal-progress';

/**
 * Recompute the cached amount and completion flag of a goal inside the
 * caller's transaction. EARMARK follows its contributions; DEDICATED follows
 * the balance of its linked account.
 */
export async function applySavingsGoalBalance(
  tx: Prisma.TransactionClient,
  goalId: string,
  now: Date,
): Promise<void> {
  const goal = await tx.finSavingsGoal.findUniqueOrThrow({
    where: { id: goalId },
  });
  const progress =
    goal.mode === 'DEDICATED'
      ? await resolveDedicatedProgress(tx, goal)
      : await resolveEarmarkProgress(tx, goal);
  await saveGoalProgress(tx, {
    goalId,
    completedAt: goal.completedAt,
    progress,
    now,
  });
}

/** Keep every dedicated goal of an account aligned with its balance. */
export async function syncDedicatedGoalsForAccount(
  tx: Prisma.TransactionClient,
  accountId: string,
  now: Date,
): Promise<void> {
  const goals = await tx.finSavingsGoal.findMany({
    where: { accountId, mode: 'DEDICATED' },
    select: { id: true },
  });
  for (const goal of goals) {
    await applySavingsGoalBalance(tx, goal.id, now);
  }
}

/** Keep every dedicated goal of a user aligned with its account balance. */
export async function syncDedicatedGoalsForUser(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
): Promise<void> {
  const goals = await tx.finSavingsGoal.findMany({
    where: { userId, mode: 'DEDICATED' },
    select: { id: true },
  });
  for (const goal of goals) {
    await applySavingsGoalBalance(tx, goal.id, now);
  }
}

async function resolveDedicatedProgress(
  tx: Prisma.TransactionClient,
  goal: {
    targetAmount: Prisma.Decimal;
    accountId: string | null;
  },
): Promise<SavingsGoalProgress> {
  const account = goal.accountId
    ? await tx.finAccount.findFirst({
        where: { id: goal.accountId },
        select: { balance: true },
      })
    : null;
  return resolveDedicatedSavingsGoalProgress({
    targetAmount: Number(goal.targetAmount),
    accountBalance: account ? Number(account.balance) : 0,
  });
}

async function resolveEarmarkProgress(
  tx: Prisma.TransactionClient,
  goal: {
    id: string;
    targetAmount: Prisma.Decimal;
    spendReducesProgress?: boolean | null;
  },
): Promise<SavingsGoalProgress> {
  const contributions = await tx.finSavingsGoalContribution.findMany({
    where: { goalId: goal.id },
    select: { amount: true, kind: true, transactionId: true },
  });
  return resolveSavingsGoalProgress({
    targetAmount: Number(goal.targetAmount),
    allocations: contributions.map((row) => ({
      amount: Number(row.amount),
      kind: row.kind,
      transactionId: row.transactionId,
    })),
    spendReducesProgress: goal.spendReducesProgress ?? true,
  });
}

async function saveGoalProgress(
  tx: Prisma.TransactionClient,
  input: {
    goalId: string;
    completedAt: Date | null;
    progress: SavingsGoalProgress;
    now: Date;
  },
): Promise<void> {
  const { goalId, completedAt, progress, now } = input;
  await tx.finSavingsGoal.update({
    where: { id: goalId },
    data: {
      currentAmount: progress.currentAmount,
      isCompleted: progress.isCompleted,
      completedAt: progress.isCompleted ? (completedAt ?? now) : null,
    },
  });
}
