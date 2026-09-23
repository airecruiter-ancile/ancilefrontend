import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { getJwtToken, getSession } from '@/features/auth/api';
import { accessTokenSet, selectIsAuthenticated, sessionEstablished } from '@/features/auth/authSlice';
import { toastPushed } from '@/features/ui/toastSlice';

interface RequireAuthProps {
  children: ReactNode;
}

// localStorage key for the JWT — GET /auth/me is gated by JwtAuthGuard
// (Bearer-token only, ancilebackend/src/modules/auth/guards/jwt-auth.guard.ts)
// with no cookie fallback, so this token is the ENTIRE "am I logged in"
// mechanism, not just a cross-domain/ngrok convenience. It used to live in
// sessionStorage, which the browser deliberately scopes per-tab — every new
// tab (or a duplicated tab) started with none of it and got bounced to
// /login even while another tab in the same browser was fully authenticated
// (reported 2026-09-23). localStorage is shared across every tab/window of
// the same origin, so a new tab now rehydrates immediately via Priority 2
// below instead of forcing a fresh OAuth round-trip. The JWT's own bounded
// expiry (JWT_EXPIRES_IN, matching SESSION_TTL_SECONDS) already limits how
// long a stored copy is usable, so this isn't a materially larger exposure
// window than the cookie-backed session already was.
const JWT_KEY = 'ancile_access_token';

// baseApi.ts imports this alongside RequireAuth to clear the JWT on a 401;
// it's tied to JWT_KEY above and doesn't belong in its own file for one
// shared constant.
// eslint-disable-next-line react-refresh/only-export-components
export function clearStoredToken() {
  try { localStorage.removeItem(JWT_KEY); } catch { /* ignore */ }
}

// Counterpart to clearStoredToken — any login path that mints a JWT outside
// this component's own OAuth-redirect handling (e.g. LoginPage's dev-bypass
// form) must call this too, or a page refresh loses the in-memory Redux
// token entirely (Redux resets on reload; this localStorage copy is what
// Priority 2 below rehydrates from — shared across every tab, not just this
// one).
// eslint-disable-next-line react-refresh/only-export-components
export function storeToken(token: string) {
  try { localStorage.setItem(JWT_KEY, token); } catch { /* ignore */ }
}

/**
 * Session guard. On first mount it calls GET /auth/me to rehydrate the Redux
 * session from the backend cookie (set after the Azure AD OAuth callback). Once
 * the check resolves, unauthenticated visitors are redirected to /login with
 * the attempted destination preserved in navigation state.
 *
 * This call is deliberately unconditional (fires before any explicit "Sign
 * in" click) — it's how a returning visitor's already-established cookie
 * session gets recognized on page load/refresh without forcing a fresh
 * login every time; there's no client-readable signal for an httpOnly
 * cookie's presence, so the only way to know is to ask. If it fails
 * (backend unreachable) the visitor still lands on /login exactly as any
 * unauthenticated visit would — but the "could not reach the server" toast
 * only fires when there was an actual token to verify (a prior login this
 * tab already knows about); a brand-new visitor with nothing to rehydrate
 * was never going to be recognized regardless, so a failed connectivity
 * probe here is a non-event for them, not a user-facing error.
 *
 * Cross-domain note: when the OIDC callback runs on a different origin (e.g.
 * the backend is exposed via ngrok while the frontend runs on localhost), the
 * httpOnly session cookie is scoped to the ngrok domain and never reaches the
 * Vite dev server. The backend therefore embeds a short-lived JWT in the
 * redirect as ?token=<jwt>. We persist that JWT in localStorage — shared
 * across every tab of this origin, not just this one — so it survives page
 * reloads AND stays usable if the visitor opens a new tab, without requiring
 * a new sign-in either way.
 */
export function RequireAuth({ children }: RequireAuthProps) {
  const authenticated = useAppSelector(selectIsAuthenticated);
  const dispatch = useAppDispatch();
  const location = useLocation();
  const navigate = useNavigate();
  const checked = useRef(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;

    if (authenticated) {
      setReady(true);
      return;
    }

    // Priority 1: fresh JWT from the OAuth redirect (?token=<jwt>)
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get('token') ?? undefined;
    if (urlToken) {
      dispatch(accessTokenSet(urlToken));
      // Must go through React Router's own navigate, not a raw
      // window.history.replaceState — the latter updates the visible URL
      // but leaves useLocation()'s value stale (still containing ?token=).
      // If getSession() below then fails and this component redirects to
      // /login with `state: { from: location }`, that stale, still-tokened
      // location gets reused as the next login attempt's returnTo — and the
      // backend's callback appends yet another ?token= on top of it. Each
      // failed retry compounds one more token until returnTo exceeds
      // LoginStartQueryDto's 512-char cap and /auth/login starts 400ing
      // permanently. Navigating properly keeps location.search in sync so a
      // failed attempt always retries from a clean URL instead.
      navigate(location.pathname + location.hash, { replace: true });
    }

    // Priority 2: JWT persisted from a previous load — localStorage, so this
    // also covers a brand-new tab that never itself ran the OAuth redirect.
    let storedToken: string | undefined;
    if (!urlToken) {
      try { storedToken = localStorage.getItem(JWT_KEY) ?? undefined; } catch { /* ignore */ }
      if (storedToken) dispatch(accessTokenSet(storedToken));
    }

    const activeToken = urlToken ?? storedToken;

    getSession(activeToken)
      .then(async (session) => {
        if (session) {
          sessionStorage.removeItem('ancile_auth_pending');
          // Persist the URL token so reloads (and other tabs) can reuse it
          // without a new login.
          if (urlToken) {
            try { localStorage.setItem(JWT_KEY, urlToken); } catch { /* ignore */ }
          }
          dispatch(sessionEstablished(session));
          // No JWT at all — fall back to fetching one via the cookie session.
          if (!activeToken) {
            try {
              const token = await getJwtToken();
              if (token) {
                dispatch(accessTokenSet(token));
                try { localStorage.setItem(JWT_KEY, token); } catch { /* ignore */ }
              }
            } catch {
              // Token fetch failed; protected API calls will return 401.
            }
          }
        } else {
          // Session is invalid — drop any stale token so we don't loop.
          clearStoredToken();
        }
      })
      .catch(() => {
        // Backend unreachable — never fabricate a session. Leaving
        // `authenticated` false sends the visitor to /login the same as any
        // other unauthenticated visit.
        //
        // The toast only fires when there was an actual token to verify
        // (a prior login this tab/session knows about) — that's a real,
        // informative failure worth surfacing ("your session couldn't be
        // checked"). A brand-new visitor with no token at all was never
        // going to be recognized as logged in regardless of whether this
        // call succeeded, so a failed connectivity probe here is a
        // non-event for them, not an error — showing a scary "could not
        // reach the server" banner before they've ever attempted to sign
        // in is exactly the confusing ordering this was reported for.
        if (activeToken) {
          dispatch(
            toastPushed({
              variant: 'destructive',
              message: 'Could not reach the server. Make sure the backend is running and try again.',
              durationMs: 6000,
            }),
          );
        }
      })
      .finally(() => setReady(true));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready) return null;

  if (!authenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <>{children}</>;
}
