// Spec: ancilefrontend/.ai-context/specs/staff-admin.spec.md
// Task: staff-admin.T06
// ACs:  staff-admin.AC1, AC4, AC5, AC6, AC7
//
// RED PHASE — toFrontendStaffUser is not exported yet on first run.

import { describe, expect, it } from 'vitest';

import { toFrontendStaffUser } from './api';

describe('toFrontendStaffUser (staff-admin.T06)', () => {
  it('maps an active, verified staff member (AC1, AC6)', () => {
    const result = toFrontendStaffUser({
      id: 'usr-1',
      email: 'jane@ancile.com',
      displayName: 'Jane Doe',
      department: 'SALES',
      status: 'ACTIVE',
      azureAdStatus: 'verified',
      azureAdStatusLabel: 'Verified',
      lastLoginAt: '2026-09-01T00:00:00.000Z',
      roles: [{ id: 'role-1', roleCode: 'SALES', roleName: 'Sales' }],
      assignedClients: [{ id: 'client-uuid-1', clientId: 1, clientName: 'Acme West' }],
    });

    expect(result).toEqual({
      id: 'usr-1',
      fullName: 'Jane Doe',
      email: 'jane@ancile.com',
      department: 'Sales',
      roles: ['Sales'],
      azureAd: 'verified',
      azureAdLabel: 'Verified',
      status: 'active',
      lastLoginAt: '2026-09-01T00:00:00.000Z',
      assignedClientIds: ['client-uuid-1'],
    });
  });

  it('maps INACTIVE to "suspended" (AC5)', () => {
    const result = toFrontendStaffUser({
      id: 'usr-2',
      email: 'bob@ancile.com',
      displayName: 'Bob Example',
      department: 'IT',
      status: 'INACTIVE',
      azureAdStatus: 'not_linked',
      azureAdStatusLabel: 'Not Linked',
      lastLoginAt: null,
      roles: [],
      assignedClients: [],
    });

    expect(result.status).toBe('suspended');
    expect(result.department).toBe('IT');
    expect(result.lastLoginAt).toBeUndefined();
  });

  it('derives "pending" when ACTIVE but not yet verified — staff-admin.spec.md Explicitly Out of Scope note on StaffStatus', () => {
    const result = toFrontendStaffUser({
      id: 'usr-3',
      email: 'carol@ancile.com',
      displayName: 'Carol Example',
      department: 'FINANCE',
      status: 'ACTIVE',
      azureAdStatus: 'pending',
      azureAdStatusLabel: 'Pending',
      lastLoginAt: null,
      roles: [],
      assignedClients: [],
    });

    expect(result.status).toBe('pending');
  });
});
