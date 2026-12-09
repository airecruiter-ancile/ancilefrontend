import type { BmSession, Permission } from '@/features/auth/authSlice';
import {
  authFetch,
  dpopFetch,
  setAccessToken,
  signOutLocally,
  type IssuedAccessToken,
} from '@/lib/auth/tokenManager';

const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

// Starts the Azure AD login with a DPoP proof: the backend records this
// browser's key with the login state and binds the session the callback opens
// to it (dpop-session-security.spec.md, "SSO flow"). The callback redirect
// carries no token — RequireAuth's silent refresh fetches one.
export async function getAuthorizationUrl(returnTo: string): Promise<string> {
  const params = new URLSearchParams({ returnTo });
  const res = await dpopFetch(`${BASE}/auth/login?${params}`);
  if (!res.ok) throw new Error('Failed to start sign-in');
  const body = (await res.json()) as { data: { authorizationUrl: string } };
  return body.data.authorizationUrl;
}

// Revokes the session server-side (every token in it stops working), clears
// the refresh cookie and this tab's in-memory token. Returns Microsoft's
// end-session URL for an SSO session — the caller navigates there so the
// Microsoft sign-in ends too — or null.
export async function postLogout(): Promise<string | null> {
  try {
    const res = await fetch(`${BASE}/auth/logout`, { method: 'POST', credentials: 'include' });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: { logoutUrl?: string | null } };
    return body.data?.logoutUrl ?? null;
  } finally {
    signOutLocally();
  }
}

// Local-dev-only bypass for the Azure AD OIDC handshake (internal-auth-sso.spec.md,
// "Local Dev Bypass Login" revision). Backend returns 404 whenever
// NODE_ENV !== 'development', so this only ever works against a dev backend.
// Opens the same DPoP-bound session SSO does: the refresh cookie is set and
// the access token is kept in memory only.
export async function devLogin(email: string, password: string): Promise<void> {
  const res = await dpopFetch(`${BASE}/auth/dev-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? 'Dev login failed');
  }
  const body = (await res.json()) as { data: IssuedAccessToken };
  setAccessToken(body.data);
}

interface MeResponseRole {
  roleCode: string;
  roleName: string;
}

interface MeResponse {
  id: string;
  email: string;
  displayName: string;
  status: string;
  roles: MeResponseRole[];
  lastLoginAt: string | null;
  permissions: string[];
  isSuperAdmin: boolean;
}

// OAuth flow: frontend → GET /auth/login → Azure AD authorize → backend /auth/callback
// (backend exchanges code, sets the HttpOnly refresh cookie, redirects to returnTo).
// After the silent refresh, call this to rehydrate Redux from GET /auth/me.
export async function getSession(): Promise<BmSession | null> {
  const res = await authFetch(`${BASE}/auth/me`);
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw new Error('Session check failed');

  const { data: raw } = (await res.json()) as { data: MeResponse };

  // Derive two-letter initials from display name (e.g. "Raunok Mukherjee" → "RM").
  const initials = raw.displayName
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  // Real effective permissions, computed server-side (rbac-admin.spec.md B1) —
  // the live union across all of this user's roles, full catalog for Super
  // Admin. No client-side derivation or hardcoding anymore.
  const permissions = raw.permissions as Permission[];

  return {
    userId: raw.id,
    displayName: raw.displayName,
    email: raw.email,
    initials,
    roles: raw.roles.map((r) => r.roleName),
    permissions,
    lastLoginAt: raw.lastLoginAt ?? undefined,
  };
}
