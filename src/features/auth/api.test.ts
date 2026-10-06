// Spec: ancilebackend/.ai-context/specs/internal-auth-sso.spec.md
// Revision: Local Dev Bypass Login
//
// RED PHASE — devLogin does not exist yet on first run.

import { afterEach, describe, expect, it, vi } from 'vitest';

import { devLogin, getSession } from './api';

function mockFetchOnce(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('devLogin (Local Dev Bypass Login revision)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('POSTs email/password to /auth/dev-login and returns the token', async () => {
    const fetchMock = mockFetchOnce(200, { data: { accessToken: 'signed.jwt.token' } });

    const token = await devLogin('alice@ancile.com', '123456');

    expect(token).toBe('signed.jwt.token');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/auth\/dev-login$/);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ email: 'alice@ancile.com', password: '123456' });
  });

  it('throws with the backend message on failure (e.g. wrong password)', async () => {
    mockFetchOnce(401, { message: 'Invalid credentials' });

    await expect(devLogin('alice@ancile.com', 'wrong')).rejects.toThrow('Invalid credentials');
  });
});

// Bug: `/auth/me` actually returns `roles: [{roleCode, roleName}]` (an array —
// see AuthController.me() / internal-auth-sso.spec.md API03), but getSession()
// was reading a nonexistent singular `raw.roleName`, so `raw.roleName ===
// 'Super Admin'` was always false and every user, including Super Admin, got
// zero client-side permissions. Found live: a real Super Admin session hit
// "Permission required" on every RequirePermission-gated page.
describe('getSession — reads the real roles array (bugfix, not Part B)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // rbac-admin.spec.md B1 — /auth/me now returns real permissions; getSession()
  // must pass them through as-is, never derive/hardcode them client-side.
  it('passes through whatever permissions the backend returns for Super Admin', async () => {
    mockFetchOnce(200, {
      data: {
        id: 'usr-1',
        email: 'raunok@ancile.com',
        displayName: 'Raunok Mukherjee',
        status: 'ACTIVE',
        roles: [{ roleCode: 'SUPER_ADMIN', roleName: 'Super Admin' }],
        lastLoginAt: '2026-09-02T09:51:14.314Z',
        permissions: ['companies:view', 'staff:delete'],
        isSuperAdmin: true,
      },
    });

    const session = await getSession();

    expect(session?.roles).toEqual(['Super Admin']);
    expect(session?.permissions).toEqual(['companies:view', 'staff:delete']);
  });

  it('passes through a non-Super-Admin role\'s real (non-empty) permission set', async () => {
    mockFetchOnce(200, {
      data: {
        id: 'usr-2',
        email: 'sales@ancile.com',
        displayName: 'Sales Person',
        status: 'ACTIVE',
        roles: [{ roleCode: 'SALES', roleName: 'Sales' }],
        lastLoginAt: null,
        permissions: ['companies:view', 'products:view'],
        isSuperAdmin: false,
      },
    });

    const session = await getSession();

    expect(session?.roles).toEqual(['Sales']);
    expect(session?.permissions).toEqual(['companies:view', 'products:view']);
  });
});
