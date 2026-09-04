// Spec: ancilefrontend/.ai-context/specs/rbac-admin.spec.md
// Revision: Roles Admin real HTTP + select-all
// ACs:  rbac-admin.AC28, AC29
//
// RED PHASE — toFrontendRole/roleType/toFrontendMatrix are not exported yet.

import { describe, expect, it } from 'vitest';

import { roleType, toFrontendMatrix, toFrontendRole } from './api';

describe('roleType (rbac-admin.AC29 — type is derived, not a backend column)', () => {
  it('SUPER_ADMIN is system', () => {
    expect(roleType('SUPER_ADMIN')).toBe('system');
  });

  it.each(['SALES', 'FINANCE', 'OPERATIONS', 'RENEWAL_MANAGER', 'PRODUCT_MANAGER'])(
    'the seeded role %s is standard',
    (code) => {
      expect(roleType(code)).toBe('standard');
    },
  );

  it('anything else is custom', () => {
    expect(roleType('REGIONAL_SALES_MANAGER')).toBe('custom');
  });
});

describe('toFrontendMatrix (rbac-admin.AC28)', () => {
  it('sets true only for granted resource:action pairs, false everywhere else', () => {
    const matrix = toFrontendMatrix([
      { permission: { id: 'p1', resource: 'staff', action: 'view' } },
      { permission: { id: 'p2', resource: 'staff', action: 'edit' } },
    ]);

    expect(matrix.staff).toEqual({ view: true, add: false, edit: true, delete: false });
    expect(matrix.customer).toEqual({ view: false, add: false, edit: false, delete: false });
  });
});

describe('toFrontendRole (rbac-admin.AC29)', () => {
  it('maps a backend role + matrix into the frontend Role shape', () => {
    const role = toFrontendRole(
      { id: 'role-1', roleCode: 'SALES', roleName: 'Sales', description: 'Client onboarding', userCount: 12 },
      toFrontendMatrix([]),
    );

    expect(role).toMatchObject({
      id: 'role-1',
      name: 'Sales',
      description: 'Client onboarding',
      type: 'standard',
      userCount: 12,
      status: 'active',
    });
  });

  it('defaults userCount to 0 and description to empty string when absent', () => {
    const role = toFrontendRole(
      { id: 'role-2', roleCode: 'CUSTOM_ONE', roleName: 'Custom One', description: null },
      toFrontendMatrix([]),
    );

    expect(role.userCount).toBe(0);
    expect(role.description).toBe('');
  });
});
