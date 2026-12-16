import { describe, expect, it } from 'vitest';

import { clientsPath, clientUsersPath, readClientsCompanyFilter, readClientUsersFilters } from './filterLink';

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

describe('company-only links (Companies list)', () => {
  it('Client Users filtered by the company only', () => {
    const path = clientUsersPath({ companyId: 5, companyName: 'AG Logistics' });

    expect(path).toBe('/client-users?companyId=5&companyName=AG+Logistics');
    expect(readClientUsersFilters(new URLSearchParams(path.split('?')[1]))).toEqual({
      company: { companyId: 5, companyName: 'AG Logistics' },
      clientIds: [],
    });
  });

  it('the Clients list filtered by the company (its uuid, the id that list filters on)', () => {
    const path = clientsPath('uuid-company-5');

    expect(path).toBe('/client-contacts?companyId=uuid-company-5');
    expect(readClientsCompanyFilter(new URLSearchParams(path.split('?')[1]))).toBe('uuid-company-5');
    expect(readClientsCompanyFilter(new URLSearchParams(''))).toBe('all');
  });
});

