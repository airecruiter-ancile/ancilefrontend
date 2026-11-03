// Spec: ancilefrontend/.ai-context/specs/rbac-admin.spec.md
// Revision: Roles Admin real HTTP + select-all
// ACs:  rbac-admin.AC28, AC29
//
// RED PHASE — toFrontendRole/roleType/toFrontendMatrix are not exported yet.

import { describe, expect, it } from 'vitest';

import { PERMISSION_MODULE_KEYS, type RolePermissionMatrix } from '@/types/domain';

import {
  resolveModuleOrder,
  resolvePermissionIds,
  roleType,
  toFrontendMatrix,
  toFrontendRole,
  toFrontendSubscriptionActions,
  type BackendPermission,
  type BackendPermissionModule,
} from './api';

function emptyMatrix(): RolePermissionMatrix {
  const out = {} as RolePermissionMatrix;
  for (const module of PERMISSION_MODULE_KEYS) {
    out[module] = { view: false, add: false, edit: false, delete: false };
  }
  return out;
}

// The real catalog is 13 resources × 4 actions = 52 rows — this fake one
// mirrors that shape (one resource per PERMISSION_MODULE_KEYS entry) so a
// resource near the end is a genuine stand-in for one a truncated catalog
// page (the live bug this guards) would have silently excluded.
function fullCatalog(): BackendPermission[] {
  const catalog: BackendPermission[] = [];
  PERMISSION_MODULE_KEYS.forEach((module, moduleIdx) => {
    for (const action of ['view', 'add', 'edit', 'delete'] as const) {
      catalog.push({ id: `perm-${moduleIdx}-${action}`, resource: module, action });
    }
  });
  return catalog;
}

describe('resolvePermissionIds (2026-09-08 — caught a live "PUT /permissions silently drops checked resources near/past a catalog page boundary" bug)', () => {
  it('resolves every checked cell across the full catalog, including the last module (past where a 10-row page would have cut off)', () => {
    const catalog = fullCatalog();
    const lastModule = PERMISSION_MODULE_KEYS[PERMISSION_MODULE_KEYS.length - 1];
    const matrix = emptyMatrix();
    matrix[lastModule] = { view: true, add: false, edit: true, delete: false };

    const ids = resolvePermissionIds(matrix, catalog);

    const lastModuleIdx = PERMISSION_MODULE_KEYS.length - 1;
    expect(ids).toContain(`perm-${lastModuleIdx}-view`);
    expect(ids).toContain(`perm-${lastModuleIdx}-edit`);
    expect(ids).toHaveLength(2);
  });

  it('checking every cell resolves exactly one id per cell, except subscriptions:edit (51 for the real-shaped catalog — subscriptions:edit no longer exists server-side, replaced by the 6 granular subscriptionActions)', () => {
    const catalog = fullCatalog();
    const matrix = {} as RolePermissionMatrix;
    for (const module of PERMISSION_MODULE_KEYS) {
      matrix[module] = { view: true, add: true, edit: true, delete: true };
    }

    const ids = resolvePermissionIds(matrix, catalog);

    expect(ids).toHaveLength(PERMISSION_MODULE_KEYS.length * 4 - 1);
    expect(new Set(ids).size).toBe(ids.length); // no duplicates
  });

  it('an unchecked cell is never included, even if present in the catalog', () => {
    const ids = resolvePermissionIds(emptyMatrix(), fullCatalog());
    expect(ids).toHaveLength(0);
  });

  it('a checked cell missing from the catalog is silently skipped, not thrown', () => {
    const matrix = emptyMatrix();
    matrix[PERMISSION_MODULE_KEYS[0]] = { view: true, add: false, edit: false, delete: false };

    expect(() => resolvePermissionIds(matrix, [])).not.toThrow();
    expect(resolvePermissionIds(matrix, [])).toHaveLength(0);
  });

  it('regression guard: a truncated 10-row catalog page drops a later module entirely', () => {
    // This is exactly what `permissions?limit=10` produced live — the fix is
    // at the call site (fetch the whole catalog), not here; this test
    // documents why that call-site fix matters by showing what a truncated
    // catalog does to an otherwise-correctly-checked matrix.
    const truncatedCatalog = fullCatalog().slice(0, 10);
    const lastModule = PERMISSION_MODULE_KEYS[PERMISSION_MODULE_KEYS.length - 1];
    const matrix = emptyMatrix();
    matrix[lastModule] = { view: true, add: true, edit: true, delete: true };

    const ids = resolvePermissionIds(matrix, truncatedCatalog);

    expect(ids).toHaveLength(0);
  });
});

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
    expect(matrix.companies).toEqual({ view: false, add: false, edit: false, delete: false });
  });
});

describe('toFrontendSubscriptionActions (2026-10-05 — subscriptions:edit replaced by 6 granular actions)', () => {
  it('sets true only for granted subscriptions:<action> pairs, false everywhere else', () => {
    const actions = toFrontendSubscriptionActions([
      { permission: { id: 'p1', resource: 'subscriptions', action: 'pause' } },
      { permission: { id: 'p2', resource: 'subscriptions', action: 'cancel' } },
      // Unrelated resource — must not leak into the result.
      { permission: { id: 'p3', resource: 'billing', action: 'edit' } },
    ]);

    expect(actions).toEqual({
      'change-billing-date': false,
      upgrade: false,
      downgrade: false,
      pause: true,
      resume: false,
      cancel: true,
      'change-payment-method': false,
    });
  });

  it('all-false for no grants', () => {
    expect(toFrontendSubscriptionActions([])).toEqual({
      'change-billing-date': false,
      upgrade: false,
      downgrade: false,
      pause: false,
      resume: false,
      cancel: false,
      'change-payment-method': false,
    });
  });
});

describe('resolvePermissionIds — subscriptionActions parameter', () => {
  it('resolves checked subscription actions to their catalog ids, alongside the main matrix', () => {
    const catalog = [
      ...fullCatalog(),
      { id: 'sub-pause', resource: 'subscriptions', action: 'pause' },
      { id: 'sub-cancel', resource: 'subscriptions', action: 'cancel' },
      { id: 'sub-upgrade', resource: 'subscriptions', action: 'upgrade' },
    ];
    const ids = resolvePermissionIds(emptyMatrix(), catalog, {
      'change-billing-date': false,
      upgrade: true,
      downgrade: false,
      pause: true,
      resume: false,
      cancel: true,
      'change-payment-method': false,
    });

    expect(ids).toEqual(expect.arrayContaining(['sub-pause', 'sub-cancel', 'sub-upgrade']));
    expect(ids).toHaveLength(3);
  });

  it('omitting subscriptionActions entirely resolves none of them', () => {
    const catalog = [...fullCatalog(), { id: 'sub-pause', resource: 'subscriptions', action: 'pause' }];
    expect(resolvePermissionIds(emptyMatrix(), catalog)).toHaveLength(0);
  });
});

describe('toFrontendRole (rbac-admin.AC29)', () => {
  it('maps a backend role + matrix into the frontend Role shape', () => {
    const role = toFrontendRole(
      { id: 'role-1', roleCode: 'SALES', roleName: 'Sales', description: 'Client onboarding', userCount: 12 },
      toFrontendMatrix([]),
      toFrontendSubscriptionActions([]),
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
      toFrontendSubscriptionActions([]),
    );

    expect(role.userCount).toBe(0);
    expect(role.description).toBe('');
  });
});

describe('resolveModuleOrder (rbac-admin drag-to-reorder, 2026-10-06)', () => {
  function module(resource: string, sortOrder: number): BackendPermissionModule {
    return { id: `mod-${resource}`, resource, sortOrder };
  }

  it('orders every known module by sortOrder', () => {
    const order = resolveModuleOrder([
      module('subscriptions', 1),
      module('companies', 0),
      module('billing', 2),
    ]);

    expect(order.slice(0, 3)).toEqual(['companies', 'subscriptions', 'billing']);
  });

  it('falls back to PERMISSION_MODULE_KEYS order for every module missing from the backend list — covers a fresh deploy before the first reorder', () => {
    const order = resolveModuleOrder([]);

    expect(order).toEqual(PERMISSION_MODULE_KEYS);
  });

  it('appends any module missing from a partial backend list after the ones it did return, in their own stable order', () => {
    const order = resolveModuleOrder([module('products', 0), module('billing', 1)]);

    expect(order[0]).toBe('products');
    expect(order[1]).toBe('billing');
    // Every other module, in PERMISSION_MODULE_KEYS's own order, follows.
    const expectedTail = PERMISSION_MODULE_KEYS.filter(
      (key) => key !== 'products' && key !== 'billing',
    );
    expect(order.slice(2)).toEqual(expectedTail);
    expect(order).toHaveLength(PERMISSION_MODULE_KEYS.length);
  });

  it('ignores a backend row for a resource no longer in the frontend taxonomy — covers "customer", the real resource this split retired', () => {
    const order = resolveModuleOrder([
      { id: 'mod-stale', resource: 'retired-module', sortOrder: 0 },
      // 'customer' was split into companies/clients/onboarding-requests
      // (2026-10-06, per-tab permission split) — a backend row still
      // carrying the old resource string (pre-migration data) must be
      // dropped, not surfaced as a 19th/phantom module.
      { id: 'mod-customer', resource: 'customer', sortOrder: 1 },
    ]);

    expect(order).not.toContain('retired-module');
    expect(order).not.toContain('customer');
    expect(order).toHaveLength(PERMISSION_MODULE_KEYS.length);
  });
});
