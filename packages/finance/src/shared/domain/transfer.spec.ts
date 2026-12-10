import { TRANSFER_REFERENCE_WINDOW_MS } from './transfer';

describe('Transfer reference window', () => {
  it('keeps seven days between two notices with the same reference', () => {
    expect(TRANSFER_REFERENCE_WINDOW_MS).toBe(604_800_000);
  });
});
