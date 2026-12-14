import { describe, expect, it } from 'vitest';

import { clientChoiceComplete, mustPickExistingClient } from './existingClientRule';

describe('mustPickExistingClient', () => {
  it('requires an existing client once the selected company has clients', () => {
    expect(mustPickExistingClient({ companySelected: true, clientsLoading: false, clientCount: 2 })).toBe(true);
  });

  it('allows a new client for a company with no clients yet', () => {
    expect(mustPickExistingClient({ companySelected: true, clientsLoading: false, clientCount: 0 })).toBe(false);
  });

  it('holds off while the company’s clients are still loading', () => {
    expect(mustPickExistingClient({ companySelected: true, clientsLoading: true, clientCount: 0 })).toBe(true);
  });

  it('asks nothing before a company is picked', () => {
    expect(mustPickExistingClient({ companySelected: false, clientsLoading: false, clientCount: 0 })).toBe(false);
  });
});

describe('clientChoiceComplete', () => {
  it('is incomplete until one of the company’s clients is picked', () => {
    expect(clientChoiceComplete({ mustPick: true, existingClientId: undefined })).toBe(false);
    expect(clientChoiceComplete({ mustPick: true, existingClientId: 'client-uuid' })).toBe(true);
  });

  it('is complete for a company without clients (a new client is entered)', () => {
    expect(clientChoiceComplete({ mustPick: false, existingClientId: undefined })).toBe(true);
  });
});
