import { Injectable } from '@nestjs/common';
import type {
  AiCapabilityDefinition,
  AiCapabilityProvider,
  AiExecutionContext,
  JsonObject,
} from '@personal-os/contracts';
import { ACCOUNT_SCOPE_MODULE_SLUG } from '@personal-os/contracts';
import { executeDeclaredCapability } from '@personal-os/contracts';
import { UsersService } from '../application/users.service';
import {
  executeUserProfileGet,
  userProfileGetDefinition,
} from './user-profile-get';
import {
  executeUserReleaseNotesSeenMark,
  userReleaseNotesSeenMarkDefinition,
  userReleaseNotesSeenMarkUndo,
  userReleaseNotesSeenMarkUndoCheck,
} from './user-release-notes-seen-write';
import {
  executeNotificationPreferencesUpdate,
  notificationPreferencesDefinition,
  notificationPreferencesUndo,
  notificationPreferencesUndoCheck,
} from './notification-preferences-write';
import {
  executeUserModuleSettingsUpdate,
  executeUserModuleToggle,
  userModuleSettingsDefinition,
  userModuleSettingsUndo,
  userModuleSettingsUndoCheck,
  userModuleToggleDefinition,
  userModuleToggleUndo,
  userModuleToggleUndoCheck,
} from './user-module-write';
import {
  executeUserProfileUpdate,
  userProfileUndo,
  userProfileUndoCheck,
  userProfileUpdateDefinition,
} from './user-profile-write';
import {
  executeUserWeekStartUpdate,
  userWeekStartUndo,
  userWeekStartUndoCheck,
  userWeekStartUpdateDefinition,
} from './user-week-start-write';

/**
 * Capacidades de la cuenta: perfil, inicio de semana, Novedades, módulos y
 * preferencias de notificaciones. No pertenecen a un módulo de features, así
 * que declaran el alcance de la cuenta y no dependen de un interruptor de
 * módulo.
 */
@Injectable()
export class UsersAiCapabilities implements AiCapabilityProvider {
  readonly moduleSlug = ACCOUNT_SCOPE_MODULE_SLUG;

  constructor(private readonly users: UsersService) {}

  describe(): readonly AiCapabilityDefinition[] {
    return [
      userProfileGetDefinition({
        handler: (ctx) =>
          executeUserProfileGet({
            users: this.users,
            userId: ctx.userId,
          }),
      }),
      userProfileUpdateDefinition({
        handler: (ctx, args) =>
          executeUserProfileUpdate({
            users: this.users,
            userId: ctx.userId,
            args,
          }),
        undo: userProfileUndo({ users: this.users }),
        undoCheck: userProfileUndoCheck({ users: this.users }),
      }),
      userWeekStartUpdateDefinition({
        handler: (ctx, args) =>
          executeUserWeekStartUpdate({
            users: this.users,
            userId: ctx.userId,
            args,
          }),
        undo: userWeekStartUndo({ users: this.users }),
        undoCheck: userWeekStartUndoCheck({ users: this.users }),
      }),
      userReleaseNotesSeenMarkDefinition({
        handler: (ctx, args) =>
          executeUserReleaseNotesSeenMark({
            users: this.users,
            userId: ctx.userId,
            args,
          }),
        undo: userReleaseNotesSeenMarkUndo({ users: this.users }),
        undoCheck: userReleaseNotesSeenMarkUndoCheck({ users: this.users }),
      }),
      userModuleToggleDefinition({
        handler: (ctx, args) =>
          executeUserModuleToggle({
            users: this.users,
            userId: ctx.userId,
            args,
          }),
        undo: userModuleToggleUndo({ users: this.users }),
        undoCheck: userModuleToggleUndoCheck({ users: this.users }),
      }),
      userModuleSettingsDefinition({
        handler: (ctx, args) =>
          executeUserModuleSettingsUpdate({
            users: this.users,
            userId: ctx.userId,
            args,
          }),
        undo: userModuleSettingsUndo({ users: this.users }),
        undoCheck: userModuleSettingsUndoCheck({ users: this.users }),
      }),
      notificationPreferencesDefinition({
        handler: (ctx, args) =>
          executeNotificationPreferencesUpdate({
            users: this.users,
            userId: ctx.userId,
            args,
          }),
        undo: notificationPreferencesUndo({ users: this.users }),
        undoCheck: notificationPreferencesUndoCheck({ users: this.users }),
      }),
    ];
  }

  /** Las acciones de la cuenta dependen de la sesión, no de un módulo. */
  isAvailable(ctx: AiExecutionContext): boolean {
    return Boolean(ctx.userId);
  }

  readContext(): Promise<JsonObject> {
    return Promise.resolve({ scope: ACCOUNT_SCOPE_MODULE_SLUG });
  }

  /**
   * El registry ejecuta el manejador declarado; esta ruta queda para quien
   * llame al proveedor directamente y valida igual que la definición.
   */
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
