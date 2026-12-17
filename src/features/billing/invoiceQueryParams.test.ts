import { describe, expect, it } from 'vitest';

import { invoiceQueryParams } from './api';

// 2026-12-17: Invoice history's filters — shared by the list and the
// Excel / PDF export, so the file holds exactly what the page shows.

describe('invoiceQueryParams', () => {
  it('a day range is the start of the first day to the end of the last, in local time', () => {
    const params = invoiceQueryParams({ dateFrom: '2026-12-01', dateTo: '2026-12-15' });

    expect(params.get('dateFrom')).toBe(new Date(2026, 11, 1, 0, 0, 0, 0).toISOString());
    expect(params.get('dateTo')).toBe(new Date(2026, 11, 15, 23, 59, 59, 999).toISOString());
  });

  it('carries status, last-per-client, client and search; leaves out what is unset', () => {
    const params = invoiceQueryParams({
      status: 'failed',
      latestPerClient: true,
      clientId: 'client-uuid',
      search: 'lone',
    });

    expect(Object.fromEntries(params)).toEqual({
      status: 'FAILED',
      latestPerClient: 'true',
      clientId: 'client-uuid',
      search: 'lone',
    });
  });

  it('"all" statuses send no status', () => {
    expect(invoiceQueryParams({ status: 'all' }).has('status')).toBe(false);
  });
});
