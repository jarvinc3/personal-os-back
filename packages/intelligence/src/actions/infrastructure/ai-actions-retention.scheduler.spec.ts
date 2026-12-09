import { shiftUtcMonths } from '../../shared/utc-months';
import type { AiActionsRepository } from './ai-actions.repository';
import { AiActionsRetentionScheduler } from './ai-actions-retention.scheduler';

type StoredAction = { id: string; result: unknown };

function setup() {
  const listPendingRedaction = jest.fn();
  const redactSummary = jest
    .fn()
    .mockImplementation(({ ids }: { ids: readonly string[] }) =>
      Promise.resolve(ids.length),
    );
  const scheduler = new AiActionsRetentionScheduler({
    listPendingRedaction,
    redactSummary,
  } as unknown as AiActionsRepository);
  return { scheduler, listPendingRedaction, redactSummary };
}

describe('AiActionsRetentionScheduler', () => {
  const now = new Date('2026-12-09T08:00:00.000Z');

  it('resume las acciones vencidas agrupadas por resultado', async () => {
    const { scheduler, listPendingRedaction, redactSummary } = setup();
    const expired: StoredAction[] = [
      { id: 'a', result: { ok: true, data: { limitAmount: '8000.00' } } },
      { id: 'b', result: { ok: true } },
      { id: 'c', result: { ok: false, error: 'ACTION_TIMEOUT' } },
    ];
    listPendingRedaction
      .mockResolvedValueOnce(expired)
      .mockResolvedValueOnce([]);

    await expect(scheduler.redactExpired(now)).resolves.toBe(3);

    expect(listPendingRedaction).toHaveBeenCalledWith({
      cutoff: shiftUtcMonths(now, -12),
      take: 500,
    });
    expect(redactSummary).toHaveBeenCalledTimes(2);
    expect(redactSummary).toHaveBeenNthCalledWith(1, {
      ids: ['a', 'b'],
      summary: { ok: true },
      redactedAt: now,
    });
    expect(redactSummary).toHaveBeenNthCalledWith(2, {
      ids: ['c'],
      summary: { ok: false, error: 'ACTION_TIMEOUT' },
      redactedAt: now,
    });
  });

  it('no toca nada si no hay acciones de más de 12 meses', async () => {
    const { scheduler, listPendingRedaction, redactSummary } = setup();
    listPendingRedaction.mockResolvedValue([]);

    await expect(scheduler.redactExpired(now)).resolves.toBe(0);

    expect(redactSummary).not.toHaveBeenCalled();
  });

  it('repetir la corrida no cambia nada', async () => {
    const { scheduler, listPendingRedaction, redactSummary } = setup();
    listPendingRedaction
      .mockResolvedValueOnce([{ id: 'a', result: { ok: true } }])
      .mockResolvedValue([]);

    await scheduler.redactExpired(now);
    await scheduler.redactExpired(now);

    expect(redactSummary).toHaveBeenCalledTimes(1);
  });

  it('corta cuando otra corrida ya resumió el lote', async () => {
    const { scheduler, listPendingRedaction, redactSummary } = setup();
    listPendingRedaction.mockResolvedValue(
      Array.from({ length: 500 }, (_, index) => ({
        id: `action-${index}`,
        result: { ok: true },
      })),
    );
    redactSummary.mockResolvedValue(0);

    await expect(scheduler.redactExpired(now)).resolves.toBe(0);

    expect(listPendingRedaction).toHaveBeenCalledTimes(1);
    expect(redactSummary).toHaveBeenCalledTimes(1);
  });
});
