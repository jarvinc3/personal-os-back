import type { AiCapabilityDescriptor } from '@personal-os/contracts';
import {
  AI_ACTION_UNDO_REASONS,
  assessActionUndo,
  undoBlocked,
} from './ai-action-undo';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-09T12:00:00Z');

function action(overrides: Record<string, unknown> = {}) {
  return {
    status: 'SUCCESS',
    undoneAt: null,
    executedAt: new Date(NOW.getTime() - DAY_MS),
    createdAt: new Date(NOW.getTime() - 2 * DAY_MS),
    ...overrides,
  } as never;
}

function capability(undoable: boolean): AiCapabilityDescriptor {
  return {
    id: 'finance_budget_update_limit',
    moduleSlug: 'finance',
    version: 1,
    description: 'Cambia el tope de un presupuesto',
    inputSchema: { type: 'object' },
    outputSchema: { type: 'object' },
    effect: 'WRITE',
    actionPolicy: 'CONFIRM_REQUIRED',
    reversibility: undoable ? 'REVERSIBLE' : 'IRREVERSIBLE',
    confirmation: 'USER_PREFERENCE',
    undoable,
  };
}

describe('assessActionUndo', () => {
  type Case = {
    name: string;
    input: {
      action: ReturnType<typeof action>;
      descriptor: AiCapabilityDescriptor | undefined;
      windowDays?: number;
    };
    expected: { undoable: boolean; undoBlockedCode: string | null };
  };

  const cases: readonly Case[] = [
    {
      name: 'una acción aplicada dentro de la ventana se puede deshacer',
      input: { action: action(), descriptor: capability(true) },
      expected: { undoable: true, undoBlockedCode: null },
    },
    {
      name: 'justo en el borde de los 3 días todavía se puede deshacer',
      input: {
        action: action({ executedAt: new Date(NOW.getTime() - 3 * DAY_MS) }),
        descriptor: capability(true),
      },
      expected: { undoable: true, undoBlockedCode: null },
    },
    {
      name: 'pasada la ventana de 3 días no se puede deshacer',
      input: {
        action: action({
          executedAt: new Date(NOW.getTime() - 3 * DAY_MS - 1),
        }),
        descriptor: capability(true),
      },
      expected: { undoable: false, undoBlockedCode: 'UNDO_WINDOW_EXPIRED' },
    },
    {
      name: 'la ventana es configurable',
      input: {
        action: action({ executedAt: new Date(NOW.getTime() - 2 * DAY_MS) }),
        descriptor: capability(true),
        windowDays: 1,
      },
      expected: { undoable: false, undoBlockedCode: 'UNDO_WINDOW_EXPIRED' },
    },
    {
      name: 'una acción ya deshecha no se deshace otra vez',
      input: {
        action: action({ undoneAt: new Date(NOW.getTime() - 60_000) }),
        descriptor: capability(true),
      },
      expected: { undoable: false, undoBlockedCode: 'UNDO_ALREADY_DONE' },
    },
    {
      name: 'una acción pendiente no está aplicada',
      input: {
        action: action({ status: 'PENDING', executedAt: null }),
        descriptor: capability(true),
      },
      expected: { undoable: false, undoBlockedCode: 'UNDO_NOT_APPLIED' },
    },
    {
      name: 'una acción irreversible no se deshace',
      input: { action: action(), descriptor: capability(false) },
      expected: { undoable: false, undoBlockedCode: 'UNDO_IRREVERSIBLE' },
    },
    {
      name: 'sin definición registrada no hay forma de deshacer',
      input: { action: action(), descriptor: undefined },
      expected: { undoable: false, undoBlockedCode: 'UNDO_CAPABILITY_MISSING' },
    },
    {
      name: 'sin executedAt la ventana cuenta desde la creación',
      input: {
        action: action({
          executedAt: null,
          createdAt: new Date(NOW.getTime()),
        }),
        descriptor: capability(true),
      },
      expected: { undoable: true, undoBlockedCode: null },
    },
  ];

  it.each(cases)('$name', ({ input, expected }) => {
    const assessment = assessActionUndo({
      action: input.action,
      descriptor: input.descriptor,
      now: NOW,
      windowDays: input.windowDays ?? 3,
    });

    expect(assessment.undoable).toBe(expected.undoable);
    expect(assessment.undoBlockedCode).toBe(expected.undoBlockedCode);
    expect(assessment.undoBlockedReason).toBe(
      expected.undoBlockedCode
        ? AI_ACTION_UNDO_REASONS[
            expected.undoBlockedCode as keyof typeof AI_ACTION_UNDO_REASONS
          ]
        : null,
    );
  });

  it('cada motivo tiene su texto en español', () => {
    for (const reason of Object.values(AI_ACTION_UNDO_REASONS)) {
      expect(reason.trim()).not.toBe('');
      expect(reason.endsWith('.')).toBe(true);
    }
  });

  it('un bloqueo del dominio usa el mismo texto que el historial', () => {
    expect(undoBlocked('UNDO_TARGET_CHANGED')).toEqual({
      undoable: false,
      undoBlockedCode: 'UNDO_TARGET_CHANGED',
      undoBlockedReason: 'El registro cambió después de aplicar la acción.',
    });
  });
});
