import { differenceInCalendarDays, format, formatDistanceToNowStrict, parseISO } from 'date-fns';

import type { DateFormat, TimeFormat } from '@/types/domain';

const DATE_FORMAT_PATTERNS: Record<DateFormat, string> = {
  MM_DD_YYYY: 'MM-dd-yyyy',
  DD_MM_YYYY: 'dd-MM-yyyy',
  YYYY_MM_DD: 'yyyy-MM-dd',
};

// null = OFF: the time of day is left out everywhere.
const TIME_FORMAT_PATTERNS: Record<TimeFormat, string | null> = {
  H12: 'h:mm a',
  H24: 'HH:mm',
  OFF: null,
};

const TIME_WITH_SECONDS_PATTERNS: Record<TimeFormat, string | null> = {
  H12: 'h:mm:ss a',
  H24: 'HH:mm:ss',
  OFF: null,
};

/** The admin's date order without the year — for compact "12-03 · 2:30 PM" stamps. */
const SHORT_DATE_PATTERNS: Record<DateFormat, string> = {
  MM_DD_YYYY: 'MM-dd',
  DD_MM_YYYY: 'dd-MM',
  YYYY_MM_DD: 'MM-dd',
};

// Module-level cache, not a React context/store — formatDate() is called
// from plain render code all over the app (table cells, dialog labels),
// most of it with no access to a Provider tree. Set once at app boot (see
// AppShell.tsx) from the real settings.dateFormat/timeFormat backend value;
// every formatDate() call with no explicit pattern then picks it up
// automatically. Defaults match the pre-setting hardcoded behavior so
// nothing changes before the boot fetch resolves.
let currentDateFormat: DateFormat = 'MM_DD_YYYY';
let currentTimeFormat: TimeFormat = 'H12';
let currentDatePattern = DATE_FORMAT_PATTERNS.MM_DD_YYYY;

/** Called once at app boot (AppShell.tsx) once the real date/time format
 * setting has loaded — every subsequent default-pattern formatDate() call
 * reflects it. `currentTimePattern` isn't consumed by formatDate() itself
 * (which is date-only); it's exposed via `getTimeFormatPattern()` for the
 * handful of call sites that build their own date+time pattern string. */
export function setGlobalDateTimeFormat(dateFormat: DateFormat, timeFormat: TimeFormat): void {
  currentDateFormat = dateFormat;
  currentTimeFormat = timeFormat;
  currentDatePattern = DATE_FORMAT_PATTERNS[dateFormat];
}

/** False when the admin set the time format to Off — callers drop a
 * separate time line/column entirely instead of rendering it empty. */
export function isTimeShown(): boolean {
  return TIME_FORMAT_PATTERNS[currentTimeFormat] !== null;
}

/** The time of day in the admin's 12/24-hour format; '' when it's Off. */
export function formatTime(value: string | Date, opts?: { seconds?: boolean }): string {
  const pattern = (opts?.seconds ? TIME_WITH_SECONDS_PATTERNS : TIME_FORMAT_PATTERNS)[
    currentTimeFormat
  ];
  return pattern === null ? '' : format(toDate(value), pattern);
}

/**
 * Date and time in the admin's formats — `12-03-2026 2:30 PM`, or with
 * `short` the compact `12-03 · 2:30 PM`. With the time format Off, only the
 * date. The one helper for any timestamp shown with its time.
 */
export function formatDateTime(
  value: string | Date,
  opts?: { short?: boolean; seconds?: boolean },
): string {
  const date = toDate(value);
  const day = format(date, opts?.short ? SHORT_DATE_PATTERNS[currentDateFormat] : currentDatePattern);
  const time = formatTime(date, opts);
  if (time === '') return day;
  return opts?.short ? `${day} · ${time}` : `${day} ${time}`;
}

/** Date and time in the given formats rather than the saved ones — for
 * previewing a format before it's saved (Settings → General). */
export function formatDateTimeAs(
  value: string | Date,
  dateFormat: DateFormat,
  timeFormat: TimeFormat,
): string {
  const date = toDate(value);
  const day = format(date, DATE_FORMAT_PATTERNS[dateFormat]);
  const time = TIME_FORMAT_PATTERNS[timeFormat];
  return time === null ? day : `${day} ${format(date, time)}`;
}

function toDate(value: string | Date): Date {
  return typeof value === 'string' ? parseISO(value) : value;
}

/** The current global date-only pattern — same rationale as
 * `getTimeFormatPattern()`. */
export function getDateFormatPattern(): string {
  return currentDatePattern;
}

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

const USD_EXACT = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Always to the cent ($1,749.97) — for amounts that must match a Stripe
 * charge exactly (`formatCurrency` rounds to whole dollars). */
export function formatCurrencyExact(amount: number): string {
  return USD_EXACT.format(amount);
}

export function formatPercent(value: number): string {
  return PCT.format(value);
}

export function formatCompactNumber(value: number): string {
  return COMPACT_NUM.format(value);
}

/** Defaults to the admin-configured global date format (Settings → General
 * settings → Date/Time format, set via `setGlobalDateTimeFormat`) when no
 * explicit `pattern` is given. Call sites that already pass an explicit
 * date+time pattern (e.g. `'MM-dd · HH:mm'`) are untouched by the setting —
 * only the plain "date only" default is affected. */
export function formatDate(value: string | Date, pattern?: string): string {
  const date = typeof value === 'string' ? parseISO(value) : value;
  return format(date, pattern ?? currentDatePattern);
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
