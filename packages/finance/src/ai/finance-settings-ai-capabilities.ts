import { Injectable } from '@nestjs/common';
import {
  executeDeclaredCapability,
  type AiCapabilityDefinition,
  type AiCapabilityProvider,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { UsersService } from '@personal-os/users';
import { FinanceFacade } from '../finance.facade';
import {
  baseCurrencyUndo,
  baseCurrencyUndoCheck,
  baseCurrencyUpdateDefinition,
  exchangeRateListDefinition,
  executeBaseCurrencyUpdate,
  executeExchangeRateList,
} from './finance-base-currency';
import {
  executeFinanceNotificationPreferences,
  financeNotificationPreferencesDefinition,
  financeNotificationPreferencesUndo,
  financeNotificationPreferencesUndoCheck,
} from './finance-notification-preferences';

/**
 * Ajustes de Finanzas que el agente cambia desde el chat: la moneda base, los
 * tipos de cambio y los avisos del módulo. Van aparte de las capacidades de
 * dinero para no mezclar lectura de saldos con configuración.
 */
@Injectable()
export class FinanceSettingsAiCapabilities implements AiCapabilityProvider {
  readonly moduleSlug = 'finance';

  constructor(
    private readonly facade: FinanceFacade,
    private readonly users: UsersService,
  ) {}

  describe(): readonly AiCapabilityDefinition[] {
    return [
      baseCurrencyUpdateDefinition({
        handler: (ctx, args) =>
          executeBaseCurrencyUpdate({
            facade: this.facade,
            userId: ctx.userId,
            args,
          }),
        undo: baseCurrencyUndo({ facade: this.facade }),
        undoCheck: baseCurrencyUndoCheck({ facade: this.facade }),
      }),
      exchangeRateListDefinition({
        handler: (ctx, args) =>
          executeExchangeRateList({
            facade: this.facade,
            userId: ctx.userId,
            now: new Date(),
            args,
          }),
      }),
      financeNotificationPreferencesDefinition({
        handler: (ctx, args) =>
          executeFinanceNotificationPreferences({
            users: this.users,
            userId: ctx.userId,
            args,
          }),
        undo: financeNotificationPreferencesUndo({ users: this.users }),
        undoCheck: financeNotificationPreferencesUndoCheck({
          users: this.users,
        }),
      }),
    ];
  }

  isAvailable(ctx: AiExecutionContext): boolean {
    return Boolean(ctx.userId);
  }

  execute(
    ctx: AiExecutionContext,
    capabilityId: string,
    args: unknown,
  ): Promise<JsonObject> {
    return executeDeclaredCapability({
      definitions: this.describe(),
      ctx,
      capabilityId,
      args,
    });
  }
}
