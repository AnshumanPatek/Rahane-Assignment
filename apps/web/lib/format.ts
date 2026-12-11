import type { Unlimited } from './types';

const inr0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** ₹ with Indian grouping (₹1,55,025.50). Values arrive already rounded to 2 dp by the API. */
export function rupees(v: number, opts: { sign?: boolean; decimals?: 0 | 2 } = {}): string {
  const f = opts.decimals === 0 ? inr0 : inr2;
  const s = `₹${f.format(Math.abs(v))}`;
  if (v < 0) return `−${s}`;
  return opts.sign && v > 0 ? `+${s}` : s;
}

export function moneyOrUnlimited(v: number | Unlimited): string {
  return v === 'UNLIMITED' ? 'Unlimited' : rupees(v);
}

/** Index level: 26,080.45 */
export function level(v: number): string {
  return inr2.format(v).replace(/\.00$/, '');
}

export function pct(fraction: number, dp = 2): string {
  return `${(fraction * 100).toFixed(dp)}%`;
}

export function num(v: number, dp: number): string {
  const s = v.toFixed(dp);
  return s.startsWith('-') ? `−${s.slice(1)}` : s;
}

/** Shows an instant in IST regardless of the viewer's time zone. */
export function ist(iso: string): string {
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso)) + ' IST'
  );
}

/**
 * The form's datetime-local value ("2026-12-11T10:30") is a wall-clock time in IST,
 * whatever the browser's own time zone is. Append the offset explicitly.
 */
export function istLocalToIso(local: string): string {
  const withSeconds = local.length === 16 ? `${local}:00` : local;
  return `${withSeconds}+05:30`;
}

/** Current time in IST formatted for a datetime-local input. */
export function nowIstLocal(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour').replace('24', '00')}:${get('minute')}`;
}
