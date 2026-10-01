import { afterEach, describe, expect, it } from 'vitest';

import { daysUntilCalendar, formatDate, setGlobalDateTimeFormat } from './format';

function isoDaysFromNow(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

describe('daysUntilCalendar (subscription-cancellation-notice-period.spec.md)', () => {
  it('returns 0 for today', () => {
    expect(daysUntilCalendar(isoDaysFromNow(0))).toBe(0);
  });

  it('returns 9 for a date 9 calendar days out — inside the 10-day notice window', () => {
    expect(daysUntilCalendar(isoDaysFromNow(9))).toBe(9);
  });

  it('returns exactly 10 at the notice-period boundary — not inside the window', () => {
    expect(daysUntilCalendar(isoDaysFromNow(10))).toBe(10);
  });

  it('returns a negative number for a date already in the past', () => {
    expect(daysUntilCalendar(isoDaysFromNow(-5))).toBe(-5);
  });

  it('accepts a plain Date as well as an ISO string', () => {
    const date = new Date();
    date.setDate(date.getDate() + 3);
    expect(daysUntilCalendar(date)).toBe(3);
  });
});

describe('formatDate / setGlobalDateTimeFormat (Settings → General settings → Date/Time format)', () => {
  const sample = new Date(Date.UTC(2026, 9, 5)); // 2026-10-05

  afterEach(() => {
    // Restore the pre-setting default so later tests (or other files, if
    // the module instance is shared) aren't affected by a prior test's call.
    setGlobalDateTimeFormat('MM_DD_YYYY', 'H12');
  });

  it('defaults to MM-dd-yyyy before any setting has ever been applied', () => {
    expect(formatDate(sample)).toBe('10-05-2026');
  });

  it('an explicit pattern always wins over the global default', () => {
    setGlobalDateTimeFormat('DD_MM_YYYY', 'H24');
    expect(formatDate(sample, 'yyyy')).toBe('2026');
  });

  it('setGlobalDateTimeFormat(DD_MM_YYYY, ...) changes the default pattern', () => {
    setGlobalDateTimeFormat('DD_MM_YYYY', 'H12');
    expect(formatDate(sample)).toBe('05-10-2026');
  });

  it('setGlobalDateTimeFormat(YYYY_MM_DD, ...) changes the default pattern', () => {
    setGlobalDateTimeFormat('YYYY_MM_DD', 'H12');
    expect(formatDate(sample)).toBe('2026-10-05');
  });
});
