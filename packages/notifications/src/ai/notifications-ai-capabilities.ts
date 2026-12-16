import { Injectable } from '@nestjs/common';
import {
  ACCOUNT_SCOPE_MODULE_SLUG,
  executeDeclaredCapability,
  type AiCapabilityDefinition,
  type AiCapabilityProvider,
  type AiExecutionContext,
  type JsonObject,
} from '@personal-os/contracts';
import { NotificationsService } from '../application/notifications.service';
import {
  executeNotificationCreate,
  notificationCreateDefinition,
  notificationCreateUndo,
  notificationCreateUndoCheck,
} from './notification-create';
import {
  executeNotificationList,
  executeNotificationUnreadCount,
  notificationListDefinition,
  notificationUnreadCountDefinition,
} from './notification-read';
import {
  executeNotificationMarkRead,
  notificationMarkReadDefinition,
  notificationMarkReadUndo,
  notificationMarkReadUndoCheck,
} from './notification-mark-read';

/**
 * La bandeja de notificaciones es una capacidad de la cuenta: no es un módulo
 * con interruptor, así que declara el alcance de la cuenta.
 */
@Injectable()
export class NotificationsAiCapabilities implements AiCapabilityProvider {
  readonly moduleSlug = ACCOUNT_SCOPE_MODULE_SLUG;

  constructor(private readonly notifications: NotificationsService) {}

  describe(): readonly AiCapabilityDefinition[] {
    return [
      notificationListDefinition({
        handler: (ctx, args) =>
          executeNotificationList({
            notifications: this.notifications,
            userId: ctx.userId,
            args,
          }),
      }),
      notificationUnreadCountDefinition({
        handler: (ctx) =>
          executeNotificationUnreadCount({
            notifications: this.notifications,
            userId: ctx.userId,
          }),
      }),
      notificationCreateDefinition({
        handler: (ctx, args) =>
          executeNotificationCreate({
            notifications: this.notifications,
            userId: ctx.userId,
            args,
          }),
        undo: notificationCreateUndo({ notifications: this.notifications }),
        undoCheck: notificationCreateUndoCheck({
          notifications: this.notifications,
        }),
      }),
      notificationMarkReadDefinition({
        handler: (ctx, args) =>
          executeNotificationMarkRead({
            notifications: this.notifications,
            userId: ctx.userId,
            args,
          }),
        undo: notificationMarkReadUndo({ notifications: this.notifications }),
        undoCheck: notificationMarkReadUndoCheck({
          notifications: this.notifications,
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
