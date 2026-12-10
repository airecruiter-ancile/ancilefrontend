import { postLogout } from '@/features/auth/api';
import { clearStoredWizardDraft } from '@/features/onboarding/wizardDraftStorage';

/**
 * Why a staff session ended without the user signing out, carried to /login
 * as `?session=<reason>` so the page can say so (dpop-session-security.spec.md,
 * "Idle timeout warning"):
 * - `idle` — the idle limit passed with no activity in any tab;
 * - `expired` — the server refused the session (absolute lifetime, idle limit
 *   reached while the tab was asleep, signed out elsewhere, or revoked).
 */
export type SessionEndReason = 'idle' | 'expired';

const REASONS: readonly SessionEndReason[] = ['idle', 'expired'];

/**
 * `/login` under the app's basename (router.tsx) — a deployment
 * reverse-proxied under a sub-path (e.g. /ancile_bm_dev/) needs that prefix.
 */
export function loginPath(reason?: SessionEndReason): string {
  const path = `${import.meta.env.BASE_URL}login`.replace(/\/{2,}/g, '/');
  return reason ? `${path}?session=${reason}` : path;
}

export function sessionEndReason(value: string | null): SessionEndReason | null {
  return REASONS.find((reason) => reason === value) ?? null;
}

export function formatCountdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * Idle timeout: revokes the session server-side, wipes the in-memory token
 * and the saved onboarding draft, then reloads onto /login — the reload also
 * drops every cached API response. Microsoft's own sign-in is left alone, as
 * with any app's idle timeout; "Sign in with Microsoft" then needs no password.
 */
export async function endSessionForInactivity(): Promise<void> {
  clearStoredWizardDraft();
  await postLogout().catch(() => null);
  window.location.replace(loginPath('idle'));
}
