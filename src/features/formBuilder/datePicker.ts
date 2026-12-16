/**
 * Date helpers for the form Date question's own picker (DateQuestionInput).
 * Dates are plain { year, month (0–11), day } values — no time, no time zone —
 * so nothing shifts a day near midnight or across a DST change. The answer is
 * stored as `YYYY-MM-DD`, the same as the native date input it replaces.
 */

export interface Ymd {
  year: number;
  /** 0 = January. */
  month: number;
  day: number;
}

export type DatePart = 'day' | 'month' | 'year';

/** The year grid's range. */
export const MIN_YEAR = 1900;
export const MAX_YEAR = 2100;
export const YEAR_PAGE_SIZE = 12;

/** A UTC Date for a calendar day (setUTCFullYear keeps years below 100 as they are). */
function utc({ year, month, day }: Ymd): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  return date;
}

export function daysInMonth(year: number, month: number): number {
  return utc({ year, month: month + 1, day: 0 }).getUTCDate();
}

function isRealDate(year: number, month: number, day: number): boolean {
  return month >= 0 && month <= 11 && day >= 1 && day <= daysInMonth(year, month);
}

export function sameDay(a: Ymd | null, b: Ymd | null): boolean {
  return a !== null && b !== null && a.year === b.year && a.month === b.month && a.day === b.day;
}

export function addDays(date: Ymd, days: number): Ymd {
  const moved = utc({ ...date, day: date.day + days });
  return { year: moved.getUTCFullYear(), month: moved.getUTCMonth(), day: moved.getUTCDate() };
}

/** The same day number in another month, clamped to that month's length (31 Jan → 28/29 Feb). */
export function clampToMonth(year: number, month: number, day: number): Ymd {
  return { year, month, day: Math.min(day, daysInMonth(year, month)) };
}

export function todayYmd(now: Date = new Date()): Ymd {
  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
}

const pad = (value: number, length: number): string => String(value).padStart(length, '0');

/** `YYYY-MM-DD` → a date, or null when it is not a real calendar date. */
export function parseStoredDate(value: string): Ymd | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  return isRealDate(year, month, day) ? { year, month, day } : null;
}

export function formatStoredDate({ year, month, day }: Ymd): string {
  return `${pad(year, 4)}-${pad(month + 1, 2)}-${pad(day, 2)}`;
}

/** The order of day / month / year in this browser's (or `locale`'s) short dates. */
export function dateFieldOrder(locale?: string): DatePart[] {
  const parts = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(2001, 10, 22));
  const order = parts
    .map((p) => p.type)
    .filter((t): t is DatePart => t === 'day' || t === 'month' || t === 'year');
  return order.length === 3 ? order : ['month', 'day', 'year'];
}

const PLACEHOLDER: Record<DatePart, string> = { day: 'DD', month: 'MM', year: 'YYYY' };

/** `MM/DD/YYYY`, `DD/MM/YYYY` … */
export function datePlaceholder(order: DatePart[]): string {
  return order.map((part) => PLACEHOLDER[part]).join('/');
}

export function formatDisplayDate(date: Ymd, order: DatePart[]): string {
  const value: Record<DatePart, string> = {
    day: pad(date.day, 2),
    month: pad(date.month + 1, 2),
    year: pad(date.year, 4),
  };
  return order.map((part) => value[part]).join('/');
}

/**
 * Typed text in the browser's order (`/`, `-`, `.` or spaces between the
 * parts) → a date; null until it is a whole, real date with a 4-digit year.
 */
export function parseTypedDate(text: string, order: DatePart[]): Ymd | null {
  const pieces = text.trim().split(/[/\-.\s]+/);
  if (pieces.length !== 3) return null;
  const value: Partial<Record<DatePart, number>> = {};
  for (const [index, part] of order.entries()) {
    const piece = pieces[index] ?? '';
    const pattern = part === 'year' ? /^\d{4}$/ : /^\d{1,2}$/;
    if (!pattern.test(piece)) return null;
    value[part] = Number(piece);
  }
  const year = value.year ?? 0;
  const month = (value.month ?? 0) - 1;
  const day = value.day ?? 0;
  return isRealDate(year, month, day) ? { year, month, day } : null;
}

const PART_LENGTH: Record<DatePart, number> = { day: 2, month: 2, year: 4 };
const SEPARATOR = /[/.\-\s]/;

/**
 * Whether a number typed so far (`digits`, `length` digits of `fullLength`)
 * can still be finished as one between `min` and `max`.
 */
function canReach(digits: string, fullLength: number, min: number, max: number): boolean {
  if (digits === '') return true;
  const scale = 10 ** (fullLength - digits.length);
  const low = Number(digits) * scale;
  const high = low + scale - 1;
  return low <= max && high >= min;
}

/** Whether the parts typed so far (in the box's order) can still become a real date. */
function canBecomeDate(parts: string[], order: DatePart[]): boolean {
  const value: Record<DatePart, string> = { day: '', month: '', year: '' };
  order.forEach((part, index) => {
    value[part] = parts[index] ?? '';
  });
  if (!canReach(value.year, 4, MIN_YEAR, MAX_YEAR)) return false;
  if (!canReach(value.month, 2, 1, 12)) return false;
  const month = value.month.length === 2 ? Number(value.month) : null;
  const year = value.year.length === 4 ? Number(value.year) : 2000; // 2000: a leap year, so 29 Feb stays possible
  const maxDay = month === null ? 31 : daysInMonth(year, month - 1);
  return canReach(value.day, 2, 1, maxDay);
}

/**
 * Rebuilds the Date box's text from what was typed, one character at a
 * time, so only a real date (year 1900–2100) can be typed:
 * - digits only (2 + 2 + 4), letters and other characters dropped;
 * - a digit that can't lead to a real date is ignored (no month 13, no 31
 *   April, 29 February only in a leap year once the year is complete);
 * - a day / month digit that can't start a 2-digit one is the whole part
 *   ("4" as a day → "04"), and a separator after a 1-digit part pads it;
 * - "/" goes in between parts, but never at the end unless a separator was
 *   typed — so Backspace works through the slashes;
 * - a pasted stored date (YYYY-MM-DD) is shown in the box's order.
 */
export function maskTypedDate(text: string, order: DatePart[]): string {
  const stored = parseStoredDate(text.trim());
  if (stored) return formatDisplayDate(stored, order);

  const parts = ['', '', ''];
  let current = 0;
  const lengthOf = (index: number): number => PART_LENGTH[order[index] ?? 'year'];
  const fits = (candidate: string[]): boolean => canBecomeDate(candidate, order);

  for (const char of text) {
    if (/\d/.test(char)) {
      const full = parts[current]!.length === lengthOf(current);
      const index = full ? current + 1 : current;
      if (index > 2) continue;
      const typed = (full ? '' : parts[index]!) + char;
      const tries = [typed];
      if (typed.length === 1 && lengthOf(index) === 2) tries.push(`0${char}`);
      const accepted = tries.find((part) => fits(parts.map((p, i) => (i === index ? part : p))));
      if (accepted !== undefined) {
        parts[index] = accepted;
        current = index;
      }
    } else if (SEPARATOR.test(char)) {
      const part = parts[current]!;
      if (part === '' || current === 2) continue;
      if (part.length < lengthOf(current)) {
        const padded = part.padStart(lengthOf(current), '0');
        if (!fits(parts.map((p, i) => (i === current ? padded : p)))) continue;
        parts[current] = padded;
      }
      current += 1;
    }
  }
  return parts.slice(0, current + 1).join('/');
}

/** 6 weeks × 7 days, Sunday first, starting on or before the 1st of the month. */
export function monthGrid(year: number, month: number): Ymd[] {
  const first: Ymd = { year, month, day: 1 };
  const start = addDays(first, -utc(first).getUTCDay());
  return Array.from({ length: 42 }, (_, index) => addDays(start, index));
}

export function yearPageStart(year: number): number {
  return Math.floor(year / YEAR_PAGE_SIZE) * YEAR_PAGE_SIZE;
}

export function yearPage(start: number): number[] {
  return Array.from({ length: YEAR_PAGE_SIZE }, (_, index) => start + index);
}

/** Month names (`short`: Jan, `long`: January) in the given locale. */
export function monthNames(locale: string | undefined, width: 'short' | 'long'): string[] {
  const format = new Intl.DateTimeFormat(locale, { month: width, timeZone: 'UTC' });
  return Array.from({ length: 12 }, (_, month) => format.format(utc({ year: 2001, month, day: 1 })));
}

/** Weekday names, Sunday first (`narrow`: S M T …, `long`: Sunday …). */
export function weekdayNames(locale: string | undefined, width: 'narrow' | 'long'): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: width, timeZone: 'UTC' });
  // 7 Jan 2001 was a Sunday.
  return Array.from({ length: 7 }, (_, index) => format.format(utc({ year: 2001, month: 0, day: 7 + index })));
}
