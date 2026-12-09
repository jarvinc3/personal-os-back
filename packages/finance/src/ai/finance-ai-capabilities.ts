import { BadRequestException, Injectable } from '@nestjs/common';
import {
  AI_ENTITY_OPTION_TYPE,
  AiCapabilityError,
  defineAiAction,
  type AiCapabilityDefinition,
  type AiChoiceOption,
  type AiEntityOptionType,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { PrismaService } from '@personal-os/database';
import type { AiInvocationEntityRefType } from '@personal-os/core';
import { z } from 'zod';
import { AnalyticsService } from '../analytics/application/analytics.service';
import type { FinanceAiCapabilitiesPort } from '../contracts';
import { FinanceEntityLookupService } from '../entities/application/finance-entity-lookup.service';
import { toFinanceEntityContext } from '../entities/application/finance-entity-context';
import type { FinanceEntityType } from '../entities/domain/entity-reference';
// Import de valor, no `import type`: Nest resuelve la dependencia con los
// metadatos de diseño y un tipo borrado deja `Function` en el constructor.
import { FinanceFacade } from '../finance.facade';
import {
  budgetOverviewDefinition,
  executeBudgetOverview,
} from './finance-budget-overview';
import {
  budgetUpdateLimitDefinition,
  budgetUpdateLimitUndo,
  budgetUpdateLimitUndoCheck,
  executeBudgetUpdateLimit,
} from './finance-budget-update-limit';
import { financeActionInput } from './finance-action-input';

const monthlySummaryInput = z
  .object({
    month: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .describe('Mes local en formato AAAA-MM.'),
  })
  .strict();

/** Tope de opciones que una pregunta ofrece; más es una lista que nadie lee. */
const ENTITY_OPTION_LIMIT = 20;

/** Solo id y nombre: ni saldos, ni números de cuenta o tarjeta. */
function toNamedOptions(
  rows: readonly { id: string; name?: string | null }[],
): readonly AiChoiceOption[] {
  return rows
    .flatMap((row) => {
      const label = row.name?.trim();
      return label ? [{ value: row.id, label }] : [];
    })
    .slice(0, ENTITY_OPTION_LIMIT);
}

const financeEntityTypeByInvocationType: Record<
  AiInvocationEntityRefType,
  FinanceEntityType
> = {
  transaction: 'transaction',
  account: 'account',
  card: 'card',
  loan: 'loan',
  budget: 'budget',
  savings_goal: 'savingsGoal',
  receivable: 'receivable',
  subscription: 'subscription',
  merchant: 'merchant',
  category: 'category',
  institution: 'institution',
};

function localDateToUtc(
  year: number,
  monthIndex: number,
  day: number,
  timeZone: string,
): Date {
  const target = Date.UTC(year, monthIndex, day);
  let candidate = target;
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = Object.fromEntries(
      formatter
        .formatToParts(new Date(candidate))
        .filter((part) => part.type !== 'literal')
        .map((part) => [part.type, Number(part.value)]),
    ) as Record<string, number>;
    const asUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    const adjustment = target - asUtc;
    candidate += adjustment;
    if (!adjustment) {
      break;
    }
  }
  return new Date(candidate);
}

@Injectable()
export class FinanceAiCapabilities implements FinanceAiCapabilitiesPort {
  readonly moduleSlug = 'finance';

  constructor(
    private readonly analytics: AnalyticsService,
    private readonly prisma: PrismaService,
    private readonly entities: FinanceEntityLookupService,
    private readonly facade: FinanceFacade,
  ) {}

  describe(): readonly AiCapabilityDefinition[] {
    return [
      this.monthlySummaryDefinition(),
      budgetOverviewDefinition({
        handler: (ctx, args) => this.runBudgetOverview(ctx, args),
      }),
      budgetUpdateLimitDefinition({
        handler: (ctx, args) => this.runBudgetUpdateLimit(ctx, args),
        undo: budgetUpdateLimitUndo({ facade: this.facade }),
        undoCheck: budgetUpdateLimitUndoCheck({ facade: this.facade }),
      }),
    ];
  }

  private monthlySummaryDefinition(): AiCapabilityDefinition {
    return defineAiAction({
      id: 'finance_monthly_summary',
      moduleSlug: this.moduleSlug,
      title: 'Consultar el resumen del mes',
      version: 1,
      description:
        'Devuelve ingresos, gastos y flujo neto confirmados del mes solicitado en la moneda base del usuario.',
      input: financeActionInput(monthlySummaryInput),
      outputSchema: {
        type: 'object',
        properties: {
          month: { type: 'string' },
          baseCurrency: { type: 'string' },
          income: { type: 'string' },
          expenses: { type: 'string' },
          cashFlow: { type: 'string' },
        },
        required: ['month', 'baseCurrency', 'income', 'expenses', 'cashFlow'],
        additionalProperties: false,
      },
      effect: 'READ',
      handler: (ctx, args) => this.runMonthlySummary(ctx, args),
      validateOutput(value) {
        const output =
          value && typeof value === 'object' && !Array.isArray(value)
            ? (value as Record<string, unknown>)
            : null;
        if (
          !output ||
          typeof output.month !== 'string' ||
          typeof output.baseCurrency !== 'string' ||
          typeof output.income !== 'string' ||
          typeof output.expenses !== 'string' ||
          typeof output.cashFlow !== 'string'
        ) {
          throw new Error('Finance monthly summary output is invalid');
        }
        return output as JsonObject;
      },
    });
  }

  async isAvailable(ctx: AiExecutionContext): Promise<boolean> {
    const enabled = await this.prisma.userModule.findFirst({
      where: {
        userId: ctx.userId,
        isEnabled: true,
        module: { slug: this.moduleSlug },
      },
      select: { id: true },
    });
    return Boolean(enabled);
  }

  async readContext(ctx: AiExecutionContext): Promise<JsonObject> {
    const available = await this.isAvailable(ctx);
    if (!available) {
      return { available: false };
    }
    const [timeZone, baseCurrency] = await Promise.all([
      this.userTimeZone(ctx.userId),
      this.facade.getBaseCurrency(ctx.userId),
    ]);
    const currentMonth = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
    }).format(new Date());
    return { available: true, timeZone, currentMonth, baseCurrency };
  }

  private async userTimeZone(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    return user?.timezone ?? 'America/Santo_Domingo';
  }

  async resolveEntity(
    ctx: AiExecutionContext,
    ref: { type: string; id: string },
  ): Promise<JsonObject | null> {
    if (!Object.hasOwn(financeEntityTypeByInvocationType, ref.type)) {
      throw new BadRequestException(
        `Tipo de entidad no soportado: ${ref.type}`,
      );
    }
    const type =
      financeEntityTypeByInvocationType[ref.type as AiInvocationEntityRefType];
    const [entity] = await this.entities.lookup(ctx.userId, [
      { type, id: ref.id },
    ]);
    if (entity === null || entity === undefined) {
      return null;
    }
    return toFinanceEntityContext({ type: ref.type, id: ref.id, entity });
  }

  async listEntityOptions(
    ctx: AiExecutionContext,
    entityType: AiEntityOptionType,
  ): Promise<readonly AiChoiceOption[] | null> {
    switch (entityType) {
      case AI_ENTITY_OPTION_TYPE.ACCOUNT:
        return toNamedOptions(await this.facade.listAccounts(ctx.userId));
      case AI_ENTITY_OPTION_TYPE.CARD:
        return toNamedOptions(await this.facade.listCards(ctx.userId));
      case AI_ENTITY_OPTION_TYPE.CATEGORY:
        return toNamedOptions(await this.facade.listCategories(ctx.userId));
      case AI_ENTITY_OPTION_TYPE.INSTITUTION: {
        const page = await this.facade.listInstitutions(
          ctx.userId,
          ENTITY_OPTION_LIMIT,
        );
        return toNamedOptions(page.items);
      }
      default:
        return null;
    }
  }

  async execute(
    ctx: AiExecutionContext,
    capabilityId: string,
    args: unknown,
  ): Promise<JsonObject> {
    if (capabilityId === 'finance_monthly_summary') {
      return this.runMonthlySummary(ctx, args);
    }
    if (capabilityId === 'finance_budget_overview') {
      return this.runBudgetOverview(ctx, args);
    }
    if (capabilityId === 'finance_budget_update_limit') {
      return this.runBudgetUpdateLimit(ctx, args);
    }
    throw new AiCapabilityError(
      'CAPABILITY_NOT_FOUND',
      `Unknown finance capability ${capabilityId}`,
      { capabilityId },
    );
  }

  private async runMonthlySummary(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    const { month } = monthlySummaryInput.parse(args);
    const timeZone = await this.userTimeZone(ctx.userId);
    const [year, monthNumber] = month.split('-').map(Number);
    const from = localDateToUtc(year, monthNumber - 1, 1, timeZone);
    const nextMonth = localDateToUtc(year, monthNumber, 1, timeZone);
    const summary = await this.analytics.getAnalyticsSummary(
      ctx.userId,
      from.toISOString(),
      new Date(nextMonth.getTime() - 1).toISOString(),
    );
    return {
      month,
      baseCurrency: summary.baseCurrency,
      income: summary.totals.income,
      expenses: summary.totals.expenses,
      cashFlow: summary.cashFlow,
    };
  }

  private async runBudgetOverview(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    return executeBudgetOverview({
      facade: this.facade,
      userId: ctx.userId,
      timeZone: await this.userTimeZone(ctx.userId),
      now: new Date(),
      args,
    });
  }

  private runBudgetUpdateLimit(
    ctx: AiExecutionContext,
    args: unknown,
  ): Promise<JsonObject> {
    return executeBudgetUpdateLimit({
      facade: this.facade,
      userId: ctx.userId,
      args,
    });
  }
}
