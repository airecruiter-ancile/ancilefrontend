// ClientUser (not staff) login + minimal dashboard (2026-09-10). Plain fetch
// helpers, not RTK Query's baseApi — same reasoning as features/auth/api.ts's
// devLogin/getSession: this session is independent of the staff-authenticated
// API client, and there's no shared cache/invalidation need for a 1-page flow.

const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

export interface ClientSession {
  id: string;
  email: string;
  name: string;
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => null)) as { message?: string } | null;
  return body?.message ?? fallback;
}

export async function clientLogin(email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/client-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Invalid email or password.'));
  }
  const body = (await res.json()) as { data: { accessToken: string } };
  return body.data.accessToken;
}

export async function getClientSession(accessToken: string): Promise<ClientSession | null> {
  const res = await fetch(`${BASE}/auth/client-me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error('Session check failed');
  const body = (await res.json()) as { data: ClientSession };
  return body.data;
}

export async function changeClientPassword(accessToken: string, newPassword: string): Promise<void> {
  const res = await fetch(`${BASE}/auth/client-me/password`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ newPassword }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not update your password.'));
  }
}

/**
 * Sets a ClientUser's password directly from their email — no code/token
 * verification step (2026-10-16, explicit product decision: SetPasswordPage.tsx's
 * prior 3-step email -> emailed code -> new password flow was collapsed to
 * email -> new password).
 */
export async function completeClientPasswordReset(
  email: string,
  newPassword: string,
  confirmPassword: string,
  /** The welcome email link's one-time token, when the page was opened from it. */
  token?: string,
): Promise<void> {
  const res = await fetch(`${BASE}/auth/client-password/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, newPassword, confirmPassword, ...(token && { token }) }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not set your password.'));
  }
}

export type SetPasswordLinkStatus =
  | { status: 'valid'; email: string }
  | { status: 'used'; email: string }
  | { status: 'invalid' };

/** Whether the welcome email's one-time "Set your password" link can still
 * be used — 'used' once the user has already set their own password. */
export async function getSetPasswordLinkStatus(token: string): Promise<SetPasswordLinkStatus> {
  const res = await fetch(
    `${BASE}/auth/client-password/link-status?token=${encodeURIComponent(token)}`,
  );
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not check this link.'));
  }
  const body = (await res.json()) as { data?: SetPasswordLinkStatus };
  return body.data ?? { status: 'invalid' };
}

/**
 * BM -> Funnel SSO handoff (funnel-sso.spec.md) — the Client Dashboard's
 * "Go" button. Backend mints a short-lived, BM-private-key-signed JWT and
 * returns Funnel's own `?token=<jwt>` URL; this never sees or holds a key,
 * it just navigates the browser there.
 */
export async function getFunnelSsoRedirectUrl(accessToken: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/client-funnel-sso`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not open Funnel right now.'));
  }
  const body = (await res.json()) as { data: { redirectUrl: string } };
  return body.data.redirectUrl;
}
