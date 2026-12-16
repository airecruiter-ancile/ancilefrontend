import { describe, expect, it } from 'vitest';

import { clientUsersPath, readClientUsersFilters } from './filterLink';

describe('Client Users filter link', () => {
  it('builds a /client-users link with the company and client', () => {
    expect(
      clientUsersPath({ companyId: 74, companyName: 'Watson Tank & Co', clientId: 'uuid-86' }),
    ).toBe('/client-users?companyId=74&companyName=Watson+Tank+%26+Co&clientId=uuid-86');
  });

  it('reads it back as the page filters', () => {
    const params = new URLSearchParams('companyId=74&companyName=Watson+Tank+%26+Co&clientId=uuid-86');

    expect(readClientUsersFilters(params)).toEqual({
      company: { companyId: 74, companyName: 'Watson Tank & Co' },
      clientIds: ['uuid-86'],
    });
  });

  it('ignores a missing or broken company id (no filters)', () => {
    expect(readClientUsersFilters(new URLSearchParams(''))).toEqual({ company: null, clientIds: [] });
    expect(readClientUsersFilters(new URLSearchParams('companyId=abc&clientId=x'))).toEqual({
      company: null,
      clientIds: [],
    });
  });

  it('a company without a client filters by the company only', () => {
    expect(readClientUsersFilters(new URLSearchParams('companyId=5&companyName=AG'))).toEqual({
      company: { companyId: 5, companyName: 'AG' },
      clientIds: [],
    });
  });
});
