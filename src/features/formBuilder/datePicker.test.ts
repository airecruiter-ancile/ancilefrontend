import { describe, expect, it } from 'vitest';

import {
  dateFieldOrder,
  datePlaceholder,
  formatDisplayDate,
  formatStoredDate,
  monthGrid,
  parseStoredDate,
  parseTypedDate,
  YEAR_PAGE_SIZE,
  yearPage,
  yearPageStart,
} from './datePicker';

const US = ['month', 'day', 'year'] as const;
const IN = ['day', 'month', 'year'] as const;

describe('stored date format (YYYY-MM-DD)', () => {
  it('parses and formats round trip', () => {
    expect(parseStoredDate('1988-12-24')).toEqual({ year: 1988, month: 11, day: 24 });
    expect(formatStoredDate({ year: 1988, month: 1, day: 29 })).toBe('1988-02-29');
    expect(formatStoredDate({ year: 1900, month: 0, day: 1 })).toBe('1900-01-01');
  });

  it('rejects anything that is not a real calendar date', () => {
    expect(parseStoredDate('')).toBeNull();
    expect(parseStoredDate('1988-02-30')).toBeNull();
    expect(parseStoredDate('1989-02-29')).toBeNull();
    expect(parseStoredDate('24/12/1988')).toBeNull();
    expect(parseStoredDate('1988-12-24T00:00:00Z')).toBeNull();
  });

  it('knows leap years (29 Feb 1988 and 2000 exist, 1900 does not)', () => {
    expect(parseStoredDate('1988-02-29')).not.toBeNull();
    expect(parseStoredDate('2000-02-29')).not.toBeNull();
    expect(parseStoredDate('1900-02-29')).toBeNull();
  });
});

describe('the browser date order (Intl)', () => {
  it('is month / day / year in en-US and day / month / year in en-IN', () => {
    expect(dateFieldOrder('en-US')).toEqual(US);
    expect(dateFieldOrder('en-IN')).toEqual(IN);
    expect(datePlaceholder(dateFieldOrder('en-US'))).toBe('MM/DD/YYYY');
    expect(datePlaceholder(dateFieldOrder('en-GB'))).toBe('DD/MM/YYYY');
  });

  it('formats a date in that order, padded', () => {
    expect(formatDisplayDate({ year: 1988, month: 2, day: 5 }, [...US])).toBe('03/05/1988');
    expect(formatDisplayDate({ year: 1988, month: 2, day: 5 }, [...IN])).toBe('05/03/1988');
  });
});

describe('parseTypedDate', () => {
  it('reads a full date in the browser order with / - . or spaces', () => {
    expect(parseTypedDate('5/3/1988', [...IN])).toEqual({ year: 1988, month: 2, day: 5 });
    expect(parseTypedDate('5/3/1988', [...US])).toEqual({ year: 1988, month: 4, day: 3 });
    expect(parseTypedDate('24-12-1988', [...IN])).toEqual({ year: 1988, month: 11, day: 24 });
    expect(parseTypedDate('24.12.1988', [...IN])).toEqual({ year: 1988, month: 11, day: 24 });
    expect(parseTypedDate(' 24 12  1988 ', [...IN])).toEqual({ year: 1988, month: 11, day: 24 });
    expect(parseTypedDate('29/02/1988', [...IN])).toEqual({ year: 1988, month: 1, day: 29 });
  });

  it('rejects impossible dates, 2-digit years and partial input', () => {
    expect(parseTypedDate('31/02/1988', [...IN])).toBeNull();
    expect(parseTypedDate('29/02/1989', [...IN])).toBeNull();
    expect(parseTypedDate('24/12/88', [...IN])).toBeNull();
    expect(parseTypedDate('24/12/198', [...IN])).toBeNull();
    expect(parseTypedDate('24/12', [...IN])).toBeNull();
    expect(parseTypedDate('24/12/', [...IN])).toBeNull();
    expect(parseTypedDate('13/24/1988', [...US])).toBeNull();
    expect(parseTypedDate('ab/12/1988', [...IN])).toBeNull();
    expect(parseTypedDate('', [...IN])).toBeNull();
  });
});

describe('monthGrid', () => {
  it('has 6 weeks × 7 days, Sunday first, with the neighbouring months', () => {
    const grid = monthGrid(1988, 11);

    expect(grid).toHaveLength(42);
    // 1 Dec 1988 was a Thursday: Sun 27 Nov … Wed 30 Nov come first.
    expect(grid[0]).toEqual({ year: 1988, month: 10, day: 27 });
    expect(grid[4]).toEqual({ year: 1988, month: 11, day: 1 });
    expect(grid[41]).toEqual({ year: 1989, month: 0, day: 7 });
  });

  it('includes 29 Feb in a leap year', () => {
    const feb = monthGrid(1988, 1).filter((d) => d.month === 1);
    expect(feb).toHaveLength(29);
  });
});

describe('year paging', () => {
  it('starts each page of 12 at a multiple of 12', () => {
    expect(YEAR_PAGE_SIZE).toBe(12);
    expect(yearPageStart(1988)).toBe(1980);
    expect(yearPageStart(1991)).toBe(1980);
    expect(yearPageStart(1992)).toBe(1992);
    expect(yearPage(1980)).toEqual([1980, 1981, 1982, 1983, 1984, 1985, 1986, 1987, 1988, 1989, 1990, 1991]);
  });
});
