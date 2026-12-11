import { EngineError } from './types';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const DAYS_PER_YEAR = 365;

/** NSE index options expire at the close of trading: 15:30 IST (UTC+05:30). */
export const EXPIRY_TIME_IST = '15:30:00';
export const IST_OFFSET = '+05:30';

const EXPIRY_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The exact instant a contract expires: 15:30 IST on the expiry date.
 *
 * The UTC offset is written into the string, so the result is the same on a
 * server running in UTC, IST or anywhere else.
 */
export function expiryInstant(expiry: string): Date {
  if (!EXPIRY_DATE_RE.test(expiry)) {
    throw new EngineError(`Expiry must be YYYY-MM-DD, got "${expiry}"`);
  }
  const d = new Date(`${expiry}T${EXPIRY_TIME_IST}${IST_OFFSET}`);
  if (Number.isNaN(d.getTime())) {
    throw new EngineError(`Invalid expiry date "${expiry}"`);
  }
  return d;
}

/**
 * Time to expiry in years, using calendar days ÷ 365.
 *
 *   T = (expiry 15:30 IST − snapshot) in ms / (365 × 24 × 60 × 60 × 1000)
 *
 * Fractions of a day count: a snapshot at 09:15 IST on the expiry date leaves
 * 6h15m = 0.2604 days = 0.000713 years.
 *
 * Throws if the snapshot is at or after expiry: there is no time value to price.
 */
export function yearsToExpiry(snapshotTime: Date, expiry: string): number {
  if (Number.isNaN(snapshotTime.getTime())) {
    throw new EngineError('Snapshot time is not a valid date');
  }
  const ms = expiryInstant(expiry).getTime() - snapshotTime.getTime();
  if (ms <= 0) {
    throw new EngineError(
      `Snapshot ${snapshotTime.toISOString()} is at or after expiry (${expiry} 15:30 IST)`,
    );
  }
  return ms / MS_PER_DAY / DAYS_PER_YEAR;
}

/** Calendar days to expiry (fractional), for display and for the "days forward" slider limit. */
export function daysToExpiry(snapshotTime: Date, expiry: string): number {
  return yearsToExpiry(snapshotTime, expiry) * DAYS_PER_YEAR;
}
