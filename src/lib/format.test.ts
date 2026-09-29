import { describe, expect, it } from 'vitest';

import { daysUntilCalendar } from './format';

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
