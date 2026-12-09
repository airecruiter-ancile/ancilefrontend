// Spec: ancilebackend/.ai-context/specs/internal-auth-sso.spec.md (Local Dev Bypass Login)
//       ancilebackend/.ai-context/specs/dpop-session-security.spec.md

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getAccessToken, resetTokenManagerForTests, setAccessToken } from '@/lib/auth/tokenManager';

import { devLogin, getSession, postLogout } from './api';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockFetch(...responses: Response[]) {
  const fetchMock = vi.fn();
  for (const response of responses) fetchMock.mockResolvedValueOnce(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => resetTokenManagerForTests());
afterEach(() => vi.unstubAllGlobals());

describe('devLogin (Local Dev Bypass Login revision)', () => {
  it('POSTs email/password to /auth/dev-login and keeps the token in memory only', async () => {
    const fetchMock = mockFetch(
      json(200, { data: { accessToken: 'signed.jwt.token', tokenType: 'DPoP', expiresIn: 300 } }),
    );

    await devLogin('alice@ancile.com', '123456');

    expect(getAccessToken()).toBe('signed.jwt.token');
    const request = fetchMock.mock.calls[0]?.[0] as Request;
    expect(request.url).toMatch(/\/auth\/dev-login$/);
    expect(request.method).toBe('POST');
    expect(request.credentials).toBe('include');
    expect(await request.json()).toEqual({ email: 'alice@ancile.com', password: '123456' });
  });

  it('throws with the backend message on failure (e.g. wrong password)', async () => {
    mockFetch(json(401, { message: 'Invalid credentials' }));

    await expect(devLogin('alice@ancile.com', 'wrong')).rejects.toThrow('Invalid credentials');
    expect(getAccessToken()).toBeNull();
  });
});

describe('postLogout', () => {
  it('returns the Microsoft end-session URL and wipes the in-memory token', async () => {
    setAccessToken({ accessToken: 'a.b.c', tokenType: 'DPoP', expiresIn: 300 });
    mockFetch(json(200, { data: { logoutUrl: 'https://login.microsoftonline.com/t/logout' } }));

    await expect(postLogout()).resolves.toBe('https://login.microsoftonline.com/t/logout');
    expect(getAccessToken()).toBeNull();
  });

  it('still wipes the token when the server is unreachable', async () => {
    setAccessToken({ accessToken: 'a.b.c', tokenType: 'DPoP', expiresIn: 300 });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(postLogout()).rejects.toThrow();
    expect(getAccessToken()).toBeNull();
  });
});

// Bug: `/auth/me` actually returns `roles: [{roleCode, roleName}]` (an array —
// see AuthController.me() / internal-auth-sso.spec.md API03), but getSession()
// was reading a nonexistent singular `raw.roleName`, so `raw.roleName ===
// 'Super Admin'` was always false and every user, including Super Admin, got
// zero client-side permissions. Found live: a real Super Admin session hit
// "Permission required" on every RequirePermission-gated page.
describe('getSession — reads the real roles array (bugfix, not Part B)', () => {
  beforeEach(() => {
    setAccessToken({ accessToken: 'a.b.c', tokenType: 'DPoP', expiresIn: 300 });
  });

  // rbac-admin.spec.md B1 — /auth/me now returns real permissions; getSession()
  // must pass them through as-is, never derive/hardcode them client-side.
  it('passes through whatever permissions the backend returns for Super Admin', async () => {
    mockFetch(
      json(200, {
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
      }),
    );

    const session = await getSession();

    expect(session?.roles).toEqual(['Super Admin']);
    expect(session?.permissions).toEqual(['companies:view', 'staff:delete']);
  });

  it("passes through a non-Super-Admin role's real (non-empty) permission set", async () => {
    mockFetch(
      json(200, {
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
      }),
    );

    const session = await getSession();

    expect(session?.roles).toEqual(['Sales']);
    expect(session?.permissions).toEqual(['companies:view', 'products:view']);
  });
});
