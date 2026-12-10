import { IMPORT_DUPLICATE_DATE_TOLERANCE_MS } from './import-dedupe';

describe('Import duplicate tolerance', () => {
  it('keeps ten minutes between a re-sent notice and its original', () => {
    expect(IMPORT_DUPLICATE_DATE_TOLERANCE_MS).toBe(600_000);
  });
});
