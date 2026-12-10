import { DAY_MS, HOUR_MS, MINUTE_MS, SECOND_MS } from './time';

describe('time constants', () => {
  it('keeps the size of each unit in milliseconds', () => {
    expect(SECOND_MS).toBe(1_000);
    expect(MINUTE_MS).toBe(60_000);
    expect(HOUR_MS).toBe(3_600_000);
    expect(DAY_MS).toBe(86_400_000);
  });
});
