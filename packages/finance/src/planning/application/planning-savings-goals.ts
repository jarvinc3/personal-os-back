import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@personal-os/database';
import {
  clampPageLimit,
  toCursorPage,
  type CursorQueryDto,
} from '@personal-os/core';
import { FinanceOwnershipService } from '../../shared/application/finance-ownership.service';
import { assertRestored } from '../../shared/application/assert-restored';
import {
  isInvestmentAdjustmentKind,
  type InvestmentAdjustmentKind,
} from '../../shared/domain/investment-adjustment';
import {
  ACCOUNT_HAS_DEDICATED_GOAL,
  ACCOUNT_HAS_DEDICATED_GOAL_MESSAGE,
  ACCOUNT_HAS_EARMARK_GOALS,
  ACCOUNT_HAS_EARMARK_GOALS_MESSAGE,
  DEDICATED_ACCOUNT_TYPE_NOT_ALLOWED,
  DEDICATED_ACCOUNT_TYPE_NOT_ALLOWED_MESSAGE,
  GOAL_MODE_NOT_CHANGEABLE,
  GOAL_MODE_NOT_CHANGEABLE_MESSAGE,
  isDedicatedGoalAccountType,
  type SavingsGoalMode,
} from '../../shared/domain/savings-goal';
import { PlanningSavingsGoalRepository } from '../infrastructure/planning-savings-goal.repository';
import type { CreateSavingsGoalDto } from '../presentation/dto/create-savings-goal.dto';
import type { UpdateSavingsGoalDto } from '../presentation/dto/update-savings-goal.dto';
import { mapSavingsGoal, mapSavingsGoalContribution } from './planning-mappers';
import { savingsGoalUpdateFields } from './planning-savings-goal-changes';
import { assertGoalFreeBalance } from './savings-goal-free-balance';

type GoalAccount = { id: string; type: string; currency: string };

/** Savings goals of a user and the contributions that feed their balance. */
export class PlanningSavingsGoals {
  constructor(
    private readonly repo: PlanningSavingsGoalRepository,
    private readonly ownership: FinanceOwnershipService,
  ) {}

  async listSavingsGoals(userId: string) {
    const rows = await this.repo.listSavingsGoals(userId);
    return rows.map(mapSavingsGoal);
  }

  async listSavingsGoalsPage(userId: string, query: CursorQueryDto) {
    const rows = await this.repo.listSavingsGoalsPage(userId, query);
    const page = toCursorPage(rows, clampPageLimit(query.limit), (row) =>
      row.createdAt.toISOString(),
    );
    return { ...page, items: page.items.map(mapSavingsGoal) };
  }

  async getSavingsGoal(userId: string, id: string) {
    const row = await this.repo.findSavingsGoal(userId, id);
    if (!row) {
      throw new NotFoundException('Meta de ahorro no encontrada');
    }
    return mapSavingsGoal(row);
  }

  async lookupSavingsGoals(userId: string, ids: readonly string[]) {
    const rows = await this.repo.findSavingsGoalsByIds(userId, ids);
    return new Map(rows.map((row) => [row.id, mapSavingsGoal(row)]));
  }

  async createSavingsGoal(
    userId: string,
    dto: CreateSavingsGoalDto,
    now: Date,
  ) {
    const mode = dto.mode ?? 'EARMARK';
    const currency = dto.currency ?? 'DOP';
    const openingAmount = dto.currentAmount ?? 0;
    const account = await this.assertGoalAccount(
      userId,
      dto.accountId,
      currency,
    );
    this.assertDedicatedAccountType(mode, account);
    await this.assertAccountGoalModeCompatibility({
      userId,
      accountId: dto.accountId,
      mode,
    });
    if (mode === 'EARMARK' && openingAmount > 0) {
      await this.assertFreeBalance({
        userId,
        accountId: dto.accountId,
        amount: openingAmount,
      });
    }
    const created = await this.createGoalWithConflictMapping({
      userId,
      openingAmount: mode === 'DEDICATED' ? 0 : openingAmount,
      now,
      data: {
        name: dto.name.trim(),
        description: dto.description,
        targetAmount: dto.targetAmount,
        currency,
        targetDate: dto.targetDate ? new Date(dto.targetDate) : null,
        accountId: dto.accountId,
        mode,
        spendReducesProgress: dto.spendReducesProgress ?? true,
      },
    });
    return mapSavingsGoal(created);
  }

  // Public signature fixed by the controller and the tests; the repository
  // still receives the partial payload built by the changes file.
  // eslint-disable-next-line max-params
  async updateSavingsGoal(
    userId: string,
    id: string,
    dto: UpdateSavingsGoalDto,
    now: Date,
  ) {
    const existing = await this.repo.findSavingsGoal(userId, id);
    if (!existing) {
      throw new NotFoundException('Meta de ahorro no encontrada');
    }
    if (dto.mode && dto.mode !== existing.mode) {
      throw new ConflictException({
        code: GOAL_MODE_NOT_CHANGEABLE,
        message: GOAL_MODE_NOT_CHANGEABLE_MESSAGE,
      });
    }
    const nextCurrency = dto.currency ?? existing.currency;
    const nextAccountId = dto.accountId ?? existing.accountId;
    let nextAccount: GoalAccount | null = null;
    if (nextAccountId) {
      nextAccount = await this.assertGoalAccount(
        userId,
        nextAccountId,
        nextCurrency,
      );
    }
    const nextMode = dto.mode ?? existing.mode;
    const accountChanged =
      dto.accountId !== undefined && nextAccountId !== existing.accountId;
    const earmarked = Number(existing.currentAmount);
    if (existing.mode === 'DEDICATED' && nextAccount) {
      this.assertDedicatedAccountType(existing.mode, nextAccount);
    }
    if (nextAccountId && accountChanged) {
      await this.assertAccountGoalModeCompatibility({
        userId,
        accountId: nextAccountId,
        mode: existing.mode,
        excludeGoalId: id,
      });
    }
    if (
      accountChanged &&
      nextAccountId &&
      nextMode === 'EARMARK' &&
      earmarked > 0
    ) {
      await this.assertFreeBalance({
        userId,
        accountId: nextAccountId,
        amount: earmarked,
      });
    }
    await this.updateGoalWithConflictMapping({
      userId,
      id,
      data: savingsGoalUpdateFields(dto),
      now,
    });
    const saved = await this.repo.findSavingsGoal(userId, id);
    if (!saved) {
      throw new NotFoundException('Meta de ahorro no encontrada');
    }
    return mapSavingsGoal(saved);
  }

  async deleteSavingsGoal(userId: string, id: string) {
    const deleted = await this.repo.deleteSavingsGoal(userId, id);
    if (deleted.count === 0) {
      throw new NotFoundException('Meta de ahorro no encontrada');
    }
    return { success: true };
  }

  async restoreSavingsGoal(userId: string, id: string, now: Date) {
    const restored = await this.repo.restoreSavingsGoal(userId, id, now);
    assertRestored(restored, 'Savings goal not found');
    return { success: true };
  }

  async listSavingsGoalContributions(
    userId: string,
    id: string,
    query: CursorQueryDto,
  ) {
    const goal = await this.assertSavingsGoalOwned(userId, id);
    if (goal.mode === 'DEDICATED') {
      return this.listDedicatedGoalHistory(goal, query);
    }
    const rows = await this.repo.listSavingsGoalContributions(id, query);
    const page = toCursorPage(rows, clampPageLimit(query.limit), (row) =>
      row.contributedAt.toISOString(),
    );
    return { ...page, items: page.items.map(mapSavingsGoalContribution) };
  }

  /** Una asignación propia, para comprobar que sigue intacta antes de deshacer. */
  async getSavingsGoalContribution(
    userId: string,
    goalId: string,
    contributionId: string,
  ) {
    await this.assertSavingsGoalOwned(userId, goalId);
    const row = await this.repo.findSavingsGoalContribution(
      goalId,
      contributionId,
    );
    if (!row) {
      throw new NotFoundException('Aporte no encontrado');
    }
    return mapSavingsGoalContribution(row);
  }

  private async listDedicatedGoalHistory(
    goal: {
      id: string;
      userId: string;
      accountId: string | null;
    },
    query: CursorQueryDto,
  ) {
    if (!goal.accountId) {
      return { items: [], nextCursor: null, hasMore: false };
    }
    const rows = await this.repo.listDedicatedGoalAdjustments(
      goal.userId,
      goal.accountId,
      query,
    );
    const page = toCursorPage(rows, clampPageLimit(query.limit), (row) =>
      row.transactionDate.toISOString(),
    );
    return {
      ...page,
      items: page.items.map((row) => mapDedicatedGoalHistoryItem(goal.id, row)),
    };
  }

  private async createGoalWithConflictMapping(input: {
    userId: string;
    data: Omit<
      Prisma.FinSavingsGoalUncheckedCreateInput,
      'userId' | 'currentAmount'
    >;
    openingAmount: number;
    now: Date;
  }) {
    try {
      return await this.repo.createSavingsGoal(input.userId, {
        data: input.data,
        openingAmount: input.openingAmount,
        now: input.now,
      });
    } catch (error) {
      this.rethrowDedicatedConflict(error);
    }
  }

  private async updateGoalWithConflictMapping(input: {
    userId: string;
    id: string;
    data: Prisma.FinSavingsGoalUncheckedUpdateManyInput;
    now: Date;
  }): Promise<void> {
    try {
      await this.repo.updateSavingsGoal(input.userId, input.id, {
        data: input.data,
        now: input.now,
      });
    } catch (error) {
      this.rethrowDedicatedConflict(error);
    }
  }

  private rethrowDedicatedConflict(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException({
        code: ACCOUNT_HAS_DEDICATED_GOAL,
        message: ACCOUNT_HAS_DEDICATED_GOAL_MESSAGE,
      });
    }
    throw error;
  }

  private assertDedicatedAccountType(
    mode: SavingsGoalMode,
    account: GoalAccount,
  ): void {
    if (mode === 'DEDICATED' && !isDedicatedGoalAccountType(account.type)) {
      throw new BadRequestException({
        code: DEDICATED_ACCOUNT_TYPE_NOT_ALLOWED,
        message: DEDICATED_ACCOUNT_TYPE_NOT_ALLOWED_MESSAGE,
      });
    }
  }

  private async assertAccountGoalModeCompatibility(input: {
    userId: string;
    accountId: string;
    mode: SavingsGoalMode;
    excludeGoalId?: string;
  }): Promise<void> {
    const goals = await this.repo.listSavingsGoalsByAccount(
      input.userId,
      input.accountId,
      input.excludeGoalId,
    );
    if (goals.some((goal) => goal.mode === 'DEDICATED')) {
      throw new ConflictException({
        code: ACCOUNT_HAS_DEDICATED_GOAL,
        message: ACCOUNT_HAS_DEDICATED_GOAL_MESSAGE,
      });
    }
    if (input.mode === 'DEDICATED' && goals.length > 0) {
      throw new ConflictException({
        code: ACCOUNT_HAS_EARMARK_GOALS,
        message: ACCOUNT_HAS_EARMARK_GOALS_MESSAGE,
      });
    }
  }

  private async assertGoalAccount(
    userId: string,
    accountId: string,
    currency: string,
  ): Promise<GoalAccount> {
    const account = await this.ownership.assertAccountOwned(userId, accountId);
    if (account.currency !== currency) {
      throw new BadRequestException(
        'La cuenta de la meta debe estar en la moneda de la meta',
      );
    }
    return account;
  }

  private assertFreeBalance(input: {
    userId: string;
    accountId: string;
    amount: number;
  }): Promise<void> {
    return assertGoalFreeBalance(
      { ownership: this.ownership, repo: this.repo },
      input,
    );
  }

  private async assertSavingsGoalOwned(userId: string, id: string) {
    const goal = await this.repo.findSavingsGoal(userId, id);
    if (!goal) {
      throw new NotFoundException('Meta de ahorro no encontrada');
    }
    return goal;
  }
}

type DedicatedGoalAdjustmentRow = Awaited<
  ReturnType<PlanningSavingsGoalRepository['listDedicatedGoalAdjustments']>
>[number];

function mapDedicatedGoalHistoryItem(
  goalId: string,
  row: DedicatedGoalAdjustmentRow,
) {
  return mapSavingsGoalContribution({
    id: row.id,
    goalId,
    amount: row.amount,
    contributedAt: row.transactionDate,
    accountId: row.accountId,
    destinationAccountId: null,
    transactionId: row.id,
    kind: dedicatedAdjustmentKind(row.adjustmentKind),
    transferGroupId: null,
    notes: null,
    createdAt: row.createdAt,
  });
}

function dedicatedAdjustmentKind(
  value: string | null,
): InvestmentAdjustmentKind {
  if (!isInvestmentAdjustmentKind(value)) {
    throw new Error(`Unexpected dedicated goal adjustment kind: ${value}`);
  }
  return value;
}
