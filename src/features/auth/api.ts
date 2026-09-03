import { PERMISSION_MODULES } from '@/features/auth/authSlice';
import type { BmSession, Permission } from '@/features/auth/authSlice';

const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

export async function getAuthorizationUrl(returnTo: string): Promise<string> {
  const params = new URLSearchParams({ returnTo });
  const res = await fetch(`${BASE}/auth/login?${params}`, { credentials: 'include' });
  if (!res.ok) throw new Error('Failed to start sign-in');
  const body = (await res.json()) as { data: { authorizationUrl: string } };
  return body.data.authorizationUrl;
}

export async function postLogout(): Promise<void> {
  await fetch(`${BASE}/auth/logout`, { method: 'POST', credentials: 'include' });
}

// Local-dev-only bypass for the Azure AD OIDC handshake (internal-auth-sso.spec.md,
// "Local Dev Bypass Login" revision). Backend returns 404 whenever
// NODE_ENV !== 'development', so this only ever works against a dev backend.
export async function devLogin(email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/dev-login`, {
    method: 'POST',
    credentials: 'include', // backend also sets the real session cookie — needed for getSession()/GET /auth/me to authenticate afterward
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? 'Dev login failed');
  }
  const body = (await res.json()) as { data: { accessToken: string } };
  return body.data.accessToken;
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
}

// OAuth flow: frontend → GET /auth/login → Azure AD authorize → backend /auth/callback
// (backend exchanges code, sets httpOnly session cookie, redirects to returnTo).
// On landing back at the frontend, call this to rehydrate Redux from the cookie.
export async function getSession(accessToken?: string): Promise<BmSession | null> {
  const headers: Record<string, string> = {};
  if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
  const res = await fetch(`${BASE}/auth/me`, { credentials: 'include', headers });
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

  // Grant all permissions to Super Admin. Other roles get no client-side permissions
  // until the backend exposes a granular permissions endpoint.
  const allPermissions: Permission[] = PERMISSION_MODULES.flatMap((m) =>
    (['view', 'add', 'edit', 'delete'] as const).map((a) => `${m}:${a}` as Permission),
  );
  // `/auth/me` returns `roles` as an array (a user can hold multiple roles) —
  // matches the actual AuthController.me() response shape, not the
  // single-string `roleName` this used to (incorrectly) expect, which meant
  // `raw.roleName === 'Super Admin'` was always false.
  const isSuperAdmin = raw.roles.some((r) => r.roleCode === 'SUPER_ADMIN');
  const permissions: Permission[] = isSuperAdmin ? allPermissions : [];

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

export async function getJwtToken(): Promise<string | null> {
  const res = await fetch(`${BASE}/auth/token`, { credentials: 'include' });
  if (!res.ok) return null;
  const body = (await res.json()) as { data: { accessToken: string } };
  return body.data.accessToken;
}
