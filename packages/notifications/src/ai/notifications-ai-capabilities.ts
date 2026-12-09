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
  executeNotificationMarkRead,
  notificationMarkReadDefinition,
  notificationMarkReadUndo,
  notificationMarkReadUndoCheck,
} from './notification-mark-read';

/**
 * Marcar notificaciones es una acción de la cuenta: la bandeja no es un módulo
 * con interruptor, así que declara el alcance de la cuenta.
 */
@Injectable()
export class NotificationsAiCapabilities implements AiCapabilityProvider {
  readonly moduleSlug = ACCOUNT_SCOPE_MODULE_SLUG;

  constructor(private readonly notifications: NotificationsService) {}

  describe(): readonly AiCapabilityDefinition[] {
    return [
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
