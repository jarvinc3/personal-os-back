import { NotFoundException } from '@nestjs/common';
import {
  ACCOUNT_SCOPE_MODULE_SLUG,
  AiCapabilityError,
  asJsonObject,
  defineAiAction,
  type AiActionHandler,
  type AiActionPreview,
  type AiActionUndoCheck,
  type AiActionUndoHandler,
  type AiActionUndoInput,
  type AiCapabilityDefinition,
  type JsonObject,
} from '@personal-os/contracts';
import { z } from 'zod';
import type { UsersService } from '../application/users.service';
import {
  RELEASE_VERSION_MAX_LENGTH,
  RELEASE_VERSION_PATTERN,
} from '../domain/release-version';
import { usersActionInput } from './users-ai-input';

const MARK_INPUT = z
  .object({
    version: z
      .string()
      .max(RELEASE_VERSION_MAX_LENGTH)
      .regex(RELEASE_VERSION_PATTERN)
      .describe('Versión de Novedades vista, con formato X.Y.Z.'),
  })
  .strict();

const RESULT_PROPERTIES: Record<string, JsonObject> = {
  version: { type: 'string' },
  previousVersion: { type: ['string', 'null'] },
};

export function userReleaseNotesSeenMarkDefinition({
  handler,
  undo,
  undoCheck,
}: {
  handler: AiActionHandler;
  undo: AiActionUndoHandler;
  undoCheck: AiActionUndoCheck;
}): AiCapabilityDefinition {
  return defineAiAction({
    id: 'user_release_notes_seen_mark',
    moduleSlug: ACCOUNT_SCOPE_MODULE_SLUG,
    title: 'Marcar la versión de Novedades como vista',
    version: 1,
    description:
      'Marca la versión de Novedades que el usuario ya vio, con formato X.Y.Z. Se deshace devolviendo la versión que tenía antes.',
    input: usersActionInput(MARK_INPUT),
    outputSchema: {
      type: 'object',
      properties: { ...RESULT_PROPERTIES },
      required: Object.keys(RESULT_PROPERTIES),
      additionalProperties: false,
    },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: 'REVERSIBLE',
    confirmation: 'USER_PREFERENCE',
    handler,
    undo,
    undoCheck,
    preview: (_ctx, args) => Promise.resolve(releaseNotesPreview(args)),
    validateOutput(value) {
      const output = asJsonObject(value);
      if (
        !output ||
        typeof output.version !== 'string' ||
        !(
          typeof output.previousVersion === 'string' ||
          output.previousVersion === null
        )
      ) {
        throw new Error('User release notes output is invalid');
      }
      return output;
    },
  });
}

function releaseNotesPreview(args: unknown): AiActionPreview {
  const { version } = MARK_INPUT.parse(args);
  return {
    summary: `Marcar la versión ${version} de Novedades como vista`,
    total: 1,
    examples: [{ label: 'Versión de Novedades', detail: version }],
    warnings: [],
  };
}

export async function executeUserReleaseNotesSeenMark({
  users,
  userId,
  args,
}: {
  users: UsersService;
  userId: string;
  args: unknown;
}): Promise<JsonObject> {
  const { version } = MARK_INPUT.parse(args);
  const current = await requireProfile({ users, userId });
  await users.markReleaseNotesSeen(userId, version);
  return {
    version,
    previousVersion: current.lastSeenReleaseVersion,
  };
}

type StoredReleaseNotes = {
  version: string;
  previousVersion: string | null;
};

function storedReleaseNotes({
  payload,
  appliedResult,
}: AiActionUndoInput): StoredReleaseNotes {
  const applied = asJsonObject(appliedResult) ?? {};
  const version = applied.version ?? payload.version;
  const previousVersion = applied.previousVersion;
  if (
    typeof version !== 'string' ||
    !(typeof previousVersion === 'string' || previousVersion === null)
  ) {
    throw new AiCapabilityError(
      'CAPABILITY_INVALID_ARGUMENTS',
      'The stored action has no release notes versions',
      {},
    );
  }
  return { version, previousVersion };
}

export function userReleaseNotesSeenMarkUndoCheck({
  users,
}: {
  users: UsersService;
}): AiActionUndoCheck {
  return async (ctx, input) => {
    const stored = storedReleaseNotes(input);
    const current = await findProfile({ users, userId: ctx.userId });
    if (!current) {
      return 'UNDO_TARGET_MISSING';
    }
    return current.lastSeenReleaseVersion === stored.version
      ? null
      : 'UNDO_TARGET_CHANGED';
  };
}

export function userReleaseNotesSeenMarkUndo({
  users,
}: {
  users: UsersService;
}): AiActionUndoHandler {
  return async (ctx, input) => {
    const stored = storedReleaseNotes(input);
    await users.markReleaseNotesSeen(ctx.userId, stored.previousVersion);
    return {
      version: stored.previousVersion,
      previousVersion: stored.version,
    };
  };
}

async function requireProfile({
  users,
  userId,
}: {
  users: UsersService;
  userId: string;
}): Promise<{ lastSeenReleaseVersion: string | null }> {
  const profile = await findProfile({ users, userId });
  if (!profile) {
    throw new AiCapabilityError('USER_NOT_FOUND', 'User not found', {});
  }
  return profile;
}

async function findProfile({
  users,
  userId,
}: {
  users: UsersService;
  userId: string;
}): Promise<{ lastSeenReleaseVersion: string | null } | null> {
  try {
    return await users.findById(userId);
  } catch (error) {
    if (error instanceof NotFoundException) {
      return null;
    }
    throw error;
  }
}
