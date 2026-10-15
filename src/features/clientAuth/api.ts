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
 * Step 1 of the set-password/forgot-password flow (SetPasswordPage.tsx) —
 * always resolves (never throws for an unknown email, same anti-
 * enumeration behavior the backend enforces) with the generic "code sent"
 * message the backend always returns.
 */
export async function requestClientPasswordResetCode(email: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/client-password/request-code`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not send a code right now.'));
  }
  const body = (await res.json()) as { data: { message: string } };
  return body.data.message;
}

/** Step 2 — verifies the emailed code, returns the short-lived reset token
 * step 3 requires. */
export async function verifyClientPasswordResetCode(email: string, code: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/client-password/verify-code`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'That code is invalid or has expired.'));
  }
  const body = (await res.json()) as { data: { resetToken: string } };
  return body.data.resetToken;
}

/** Step 3 — sets the new password using the reset token from step 2. */
export async function completeClientPasswordReset(
  resetToken: string,
  newPassword: string,
  confirmPassword: string,
): Promise<void> {
  const res = await fetch(`${BASE}/auth/client-password/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resetToken, newPassword, confirmPassword }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not set your password.'));
  }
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
