import { NotFoundException } from '@nestjs/common';
import {
  AiCapabilityError,
  asJsonObject,
  defineAiAction,
  type AiActionHandler,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import type { UsersService } from '@personal-os/users';
import { z } from 'zod';
import { FINANCE_NOTIFICATION_KEYS } from '../settings/finance-settings';
import { financeActionInput } from './finance-action-input';
import { REVERSIBLE_WRITE_CONFIRMATION } from './finance-ai-confirmation';
import { asObject } from './finance-ai-views';

const FINANCE_MODULE_SLUG = 'finance';

const NOTIFICATION_KEYS = FINANCE_NOTIFICATION_KEYS;

const SWITCH_KEYS = [
  NOTIFICATION_KEYS.budgetAlerts,
  NOTIFICATION_KEYS.aiSuggestions,
  NOTIFICATION_KEYS.transactionDetected,
  NOTIFICATION_KEYS.monthlyReport,
  NOTIFICATION_KEYS.weeklySummary,
  NOTIFICATION_KEYS.cardDueDate,
  NOTIFICATION_KEYS.unusualExpense,
  NOTIFICATION_KEYS.recurringAlerts,
  NOTIFICATION_KEYS.subscriptionReminders,
  NOTIFICATION_KEYS.priceIncreaseAlerts,
  NOTIFICATION_KEYS.balanceIntegrity,
] as const;

type SwitchKey = (typeof SWITCH_KEYS)[number];

const SWITCHES_INPUT = z
  .object(
    Object.fromEntries(
      SWITCH_KEYS.map((key) => [
        key,
        z.boolean().describe(`Aviso ${key}.`).optional(),
      ]),
    ) as Record<SwitchKey, z.ZodOptional<z.ZodBoolean>>,
  )
  .strict()
  .refine(
    (value) => changedSwitches(value).length > 0,
    'Indica al menos un aviso de Finanzas',
  );

const SWITCH_PROPERTIES: Record<string, JsonObject> = Object.fromEntries(
  SWITCH_KEYS.map((key) => [key, { type: 'boolean' }]),
);

const RESULT_PROPERTIES: Record<string, JsonObject> = {
  ...SWITCH_PROPERTIES,
  previous: {
    type: 'object',
    properties: { ...SWITCH_PROPERTIES },
    required: [],
    additionalProperties: false,
  },
};

export function financeNotificationPreferencesDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'finance_notification_preferences_update',
    moduleSlug: FINANCE_MODULE_SLUG,
    title: 'Cambiar los avisos de Finanzas',
    version: 1,
    description:
      'Enciende o apaga cada aviso de Finanzas: presupuestos, sugerencias de IA, transacciones detectadas, reporte mensual, resumen semanal, vencimiento de tarjeta, gasto inusual, recurrentes, recordatorios de suscripciones, aumento de precio e integridad de saldo. Se deshace devolviendo cada aviso al valor que tenía.',
    input: financeActionInput(SWITCHES_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...RESULT_PROPERTIES },
      required: Object.keys(RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: REVERSIBLE_WRITE_CONFIRMATION,
    handler,
    undo,
    undoCheck,
    validateOutput(value) {
      const output = asObject(value);
      if (!output || !asObject(output.previous)) {
        throw new Error('Finance notification preferences output is invalid');
      }
      return output;
    },
  });
}

export async function executeFinanceNotificationPreferences({
  users,
  userId,
  args,
}: {
  users: UsersService;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const input = SWITCHES_INPUT.parse(args);
  const previous = await readSwitches({ users, userId });
  const updated = await users.updateModuleConfig(userId, FINANCE_MODULE_SLUG, {
    config: { notifications: input },
  });
  return {
    ...resolvedSwitches(updated),
    previous: pickChangedSwitches(previous, changedSwitches(input)),
  };
}

function changedSwitches(input: object): SwitchKey[] {
  const switches = input as Record<string, unknown>;
  return SWITCH_KEYS.filter((key) => switches[key] !== undefined);
}

/** Un aviso sin guardar vale lo que dice el default del módulo. */
function resolvedSwitches(profile: {
  userModules: ReadonlyArray<{ slug: string; config: unknown }>;
}): Record<SwitchKey, boolean> {
  const stored = storedSwitches(profile);
  return Object.fromEntries(
    SWITCH_KEYS.map((key) => [key, stored[key] !== false]),
  ) as Record<SwitchKey, boolean>;
}

function storedSwitches(profile: {
  userModules: ReadonlyArray<{ slug: string; config: unknown }>;
}): Record<string, unknown> {
  const row = profile.userModules.find(
    (userModule) => userModule.slug === FINANCE_MODULE_SLUG,
  );
  return asJsonObject(asJsonObject(row?.config)?.notifications) ?? {};
}

function pickChangedSwitches(
  previous: Record<SwitchKey, boolean>,
  changed: readonly SwitchKey[],
): JsonObject {
  const picked: JsonObject = {};
  for (const key of changed) {
    picked[key] = previous[key];
  }
  return picked;
}

async function readSwitches({
  users,
  userId,
}: {
  users: UsersService;
  userId: string;
}): Promise<Record<SwitchKey, boolean>> {
  const profile = await users.findById(userId);
  return resolvedSwitches(profile);
}

type StoredSwitches = {
  applied: JsonObject;
  previous: JsonObject;
};

function storedSwitchUpdate({
  payload,
  appliedResult,
}: AiActionUndoInput): StoredSwitches {
  const applied = asObject(appliedResult) ?? {};
  const previous = asObject(applied.previous);
  if (!previous || !isSwitchMap(previous)) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no finance notification switches',
      { keys: Object.keys(payload) },
    );
  }
  return { applied, previous };
}

/** Solo los once avisos, cada uno con su booleano. */
function isSwitchMap(value: JsonObject): boolean {
  const keys = Object.keys(value);
  return (
    keys.length > 0 &&
    keys.every(
      (key) =>
        SWITCH_KEYS.includes(key as SwitchKey) &&
        typeof value[key] === 'boolean',
    )
  );
}

/** Deshacer solo procede si los avisos tocados siguen como los dejó. */
export function financeNotificationPreferencesUndoCheck({
  users,
}: {
  users: UsersService;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedSwitchUpdate(input);
    const current = await findSwitches({ users, userId: ctx.userId });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    const untouched = Object.keys(stored.previous).every(
      (key) => current[key as SwitchKey] === stored.applied[key],
    );
    return untouched ? null : 'UNDO_TARGET_CHANGED';
  };
}

export function financeNotificationPreferencesUndo({
  users,
}: {
  users: UsersService;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedSwitchUpdate(input);
    await users.updateModuleConfig(ctx.userId, FINANCE_MODULE_SLUG, {
      config: { notifications: stored.previous },
    });
    return stored.previous;
  };
}

async function findSwitches({
  users,
  userId,
}: {
  users: UsersService;
  userId: string;
}): Promise<Record<SwitchKey, boolean> | null> {
  try {
    return await readSwitches({ users, userId });
  } catch (error) {
    if (error instanceof NotFoundException) {
      return null;
    }
    throw error;
  }
}
