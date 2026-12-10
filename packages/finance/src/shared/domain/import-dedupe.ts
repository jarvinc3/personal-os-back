import { MINUTE_MS } from '@personal-os/contracts';

/** Max transaction-date drift allowed when matching a re-sent bank notice. */
export const IMPORT_DUPLICATE_DATE_TOLERANCE_MS = 10 * MINUTE_MS;
