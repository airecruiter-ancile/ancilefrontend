import { describe, expect, it } from 'vitest';

import { toFrontendClientUser } from './api';

describe('toFrontendClientUser (2026-09-09 — client-user-multi-client)', () => {
  it('maps one person with several client assignments into one row with an assignments array', () => {
    const result = toFrontendClientUser({
      id: 'cu-1',
      clientUserId: 1,
      name: 'Jane',
      email: 'jane@acme.com',
      createdBy: 'bm-user-1',
      createdByName: 'Raunok Mukherjee',
      createdAt: '2026-08-01T00:00:00.000Z',
      assignments: [
        {
          assignmentId: 'assign-1',
          clientId: 'client-uuid-1',
          clientName: 'Acme West',
          companyName: 'Acme Inc',
          status: 'ACTIVE',
          isPrimary: true,
          role: { id: 1, name: 'Admin' },
          invitedAt: '2026-08-01T00:00:00.000Z',
          activatedAt: '2026-08-02T00:00:00.000Z',
        },
        {
          assignmentId: 'assign-2',
          clientId: 'client-uuid-2',
          clientName: 'Acme East',
          companyName: 'Acme Inc',
          status: 'INVITED',
          isPrimary: false,
          role: { id: 2, name: 'Data Operator' },
          invitedAt: '2026-09-01T00:00:00.000Z',
          activatedAt: null,
        },
      ],
    });

    expect(result.id).toBe('cu-1');
    expect(result.fullName).toBe('Jane');
    expect(result.assignments).toHaveLength(2);
    expect(result.assignments[0]).toMatchObject({
      assignmentId: 'assign-1',
      clientName: 'Acme West',
      status: 'active',
      isPrimary: true,
      roleName: 'Admin',
    });
    expect(result.assignments[1]).toMatchObject({
      assignmentId: 'assign-2',
      clientName: 'Acme East',
      status: 'invited',
      isPrimary: false,
      roleName: 'Data Operator',
      activatedAt: undefined,
    });
  });

  it('a person with zero assignments (edge case) maps to an empty array, not an error', () => {
    const result = toFrontendClientUser({
      id: 'cu-1',
      clientUserId: 1,
      name: 'Jane',
      email: 'jane@acme.com',
      createdBy: 'bm-user-1',
      createdByName: null,
      createdAt: '2026-08-01T00:00:00.000Z',
      assignments: [],
    });

    expect(result.assignments).toEqual([]);
  });
});
