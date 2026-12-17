import { Logger } from '@nestjs/common';
import {
  AiSignalStuckAlertScheduler,
  STUCK_SIGNAL_ALERT_THRESHOLD,
  STUCK_SIGNAL_MIN_AGE_MINUTES,
} from './ai-signal-stuck-alert.scheduler';

function buildScheduler(count: number) {
  const queryRaw = jest.fn().mockResolvedValue([{ count }]);
  const scheduler = new AiSignalStuckAlertScheduler({
    $queryRaw: queryRaw,
  } as never);
  return { scheduler, queryRaw };
}

describe('AiSignalStuckAlertScheduler', () => {
  it('logs a severity error when stuck ROUTED signals exceed the threshold', async () => {
    const { scheduler, queryRaw } = buildScheduler(
      STUCK_SIGNAL_ALERT_THRESHOLD + 1,
    );
    const loggerError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await scheduler.checkStuckSignals();

    expect(queryRaw).toHaveBeenCalledTimes(1);
    const cutoff = queryRaw.mock.calls[0][1] as Date;
    const ageMs = Date.now() - cutoff.getTime();
    expect(ageMs).toBeGreaterThanOrEqual(STUCK_SIGNAL_MIN_AGE_MINUTES * 60_000);
    expect(ageMs).toBeLessThan((STUCK_SIGNAL_MIN_AGE_MINUTES + 1) * 60_000);
    expect(loggerError).toHaveBeenCalledWith(
      {
        stuckSignals: STUCK_SIGNAL_ALERT_THRESHOLD + 1,
        threshold: STUCK_SIGNAL_ALERT_THRESHOLD,
        minAgeMinutes: STUCK_SIGNAL_MIN_AGE_MINUTES,
      },
      'ai.signal.routed stuck signals above threshold',
    );
    loggerError.mockRestore();
  });

  it('stays quiet at or below the threshold', async () => {
    const { scheduler } = buildScheduler(STUCK_SIGNAL_ALERT_THRESHOLD);
    const loggerError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await scheduler.checkStuckSignals();

    expect(loggerError).not.toHaveBeenCalled();
    loggerError.mockRestore();
  });

  it('treats an empty aggregate result as zero stuck signals', async () => {
    const queryRaw = jest.fn().mockResolvedValue([]);
    const scheduler = new AiSignalStuckAlertScheduler({
      $queryRaw: queryRaw,
    } as never);
    const loggerError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await scheduler.checkStuckSignals();

    expect(loggerError).not.toHaveBeenCalled();
    loggerError.mockRestore();
  });
});
