import { differenceInCalendarDays, format, formatDistanceToNowStrict, parseISO } from 'date-fns';

/**
 * Money is displayed in USD across BM (per prototype V2 pricing).
 * Multi-currency is called out as out of scope in BRD §17.
 */
const USD = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const USD_COMPACT = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});

const PCT = new Intl.NumberFormat('en-US', {
  style: 'percent',
  maximumFractionDigits: 0,
});

const COMPACT_NUM = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

export function formatCurrency(amount: number, opts?: { compact?: boolean }): string {
  return (opts?.compact ? USD_COMPACT : USD).format(amount);
}

export function formatPercent(value: number): string {
  return PCT.format(value);
}

export function formatCompactNumber(value: number): string {
  return COMPACT_NUM.format(value);
}

export function formatDate(value: string | Date, pattern = 'dd MMM yyyy'): string {
  const date = typeof value === 'string' ? parseISO(value) : value;
  return format(date, pattern);
}

export function formatRelative(value: string | Date): string {
  const date = typeof value === 'string' ? parseISO(value) : value;
  return formatDistanceToNowStrict(date, { addSuffix: true });
}

/** Whole calendar days from today until `value` (negative if `value` is in
 * the past) — used by CancelSubscriptionDialog's 10-day notice-period check
 * (subscription-cancellation-notice-period.spec.md). Mirrors the backend's
 * own `differenceInCalendarDays` (src/shared/date-math.ts) so both sides
 * agree on the same boundary; the backend re-validates regardless. */
export function daysUntilCalendar(value: string | Date): number {
  const date = typeof value === 'string' ? parseISO(value) : value;
  return differenceInCalendarDays(date, new Date());
}
