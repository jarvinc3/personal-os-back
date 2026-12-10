import { Inject, Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { NotificationIntentSink } from '@personal-os/contracts';
import { NOTIFICATION_INTENT_SINK } from '@personal-os/contracts';
import { FinanceEvents } from '../contracts';
import { ResolveUserBaseCurrencyUseCase } from '../fx/application/resolve-user-base-currency';
import { FINANCE_NOTIFICATION_KEYS } from '../settings/finance-settings';
import {
  toFinanceDomainEvent,
  type EmittedFinanceEvent,
} from './finance-event-envelope';
import {
  buildFinanceIntent,
  FINANCE_MODULE_SLUG,
} from './finance-intent-builder';
import {
  formatNotificationAmount,
  unusualExpenseCopy,
} from './finance-notification-copy';
import { PrismaUnusualExpenseRepository } from './prisma-unusual-expense.repository';
import { compareUnusualExpense } from './unusual-expense';

/** Aviso propio del gasto inusual: no reemplaza al de «gasto registrado». */
const UNUSUAL_EXPENSE_NOTICE_TYPE = 'transaction.unusual';

/**
 * Un gasto confirmado se compara con el historial de su categoría. Va aparte
 * del traductor de eventos porque necesita leer ese historial: el intent sale
 * ya resuelto y el sink entrega un solo aviso por movimiento.
 */
@Injectable()
export class FinanceUnusualExpenseListener {
  constructor(
    private readonly expenses: PrismaUnusualExpenseRepository,
    private readonly baseCurrency: ResolveUserBaseCurrencyUseCase,
    @Inject(NOTIFICATION_INTENT_SINK)
    private readonly sink: NotificationIntentSink,
  ) {}

  @OnEvent(FinanceEvents.TRANSACTION_CONFIRMED, { suppressErrors: false })
  async onTransactionConfirmed(emitted: EmittedFinanceEvent): Promise<void> {
    const event = toFinanceDomainEvent(
      FinanceEvents.TRANSACTION_CONFIRMED,
      emitted,
    );
    const userId = event.userId;
    if (!userId || event.payload.announce === false) {
      return;
    }
    const expense = await this.expenses.findExpense(
      userId,
      event.payload.transactionId,
    );
    if (!expense) {
      return;
    }
    const history = await this.expenses.previousAmounts({
      userId,
      categoryId: expense.categoryId,
      transactionId: expense.transactionId,
      transactionDate: expense.transactionDate,
    });
    const comparison = compareUnusualExpense({
      amount: expense.amountBaseCurrency,
      history,
    });
    if (!comparison) {
      return;
    }
    const currency = await this.baseCurrency.execute(userId);
    await this.sink.submit(
      buildFinanceIntent({
        event,
        userId,
        type: UNUSUAL_EXPENSE_NOTICE_TYPE,
        copy: unusualExpenseCopy({
          amountLabel: formatNotificationAmount(
            expense.amountBaseCurrency,
            currency,
          ),
          categoryName: expense.categoryName,
          times: comparison.timesMedian,
        }),
        data: {
          moduleSlug: FINANCE_MODULE_SLUG,
          notificationKey: FINANCE_NOTIFICATION_KEYS.unusualExpense,
          transactionId: expense.transactionId,
          amount: expense.amountBaseCurrency,
          currency,
          categoryId: expense.categoryId,
          categoryName: expense.categoryName,
          timesMedian: Number(comparison.timesMedian.toFixed(2)),
        },
        preferenceKey: FINANCE_NOTIFICATION_KEYS.unusualExpense,
        identity: expense.transactionId,
      }),
    );
  }
}
