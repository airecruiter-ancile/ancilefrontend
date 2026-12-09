import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { getSession } from '@/features/auth/api';
import { selectIsAuthenticated, sessionEstablished } from '@/features/auth/authSlice';
import { ensureFreshAccessToken, refreshAccessToken } from '@/lib/auth/tokenManager';

interface RequireAuthProps {
  children: ReactNode;
}

// Where the access token used to be persisted (2026-09-23 → dpop-session-
// security). Tokens are memory-only now; this sweeps the leftover copy out of
// browsers that still hold one.
const LEGACY_TOKEN_KEY = 'ancile_access_token';

function purgeLegacyTokenStorage(): void {
  try {
    localStorage.removeItem(LEGACY_TOKEN_KEY);
    sessionStorage.removeItem(LEGACY_TOKEN_KEY);
  } catch {
    /* storage blocked — nothing stored there either */
  }
}

/**
 * Session guard (dpop-session-security.spec.md, "Frontend").
 *
 * On first mount it runs the silent refresh: POST /auth/refresh with the
 * HttpOnly refresh cookie (set by the Azure AD callback, or a previous
 * refresh) and a DPoP proof from this browser's key. That yields an
 * in-memory access token; GET /auth/me then rehydrates the Redux session.
 * The same path serves a fresh SSO redirect, a page reload and a brand-new
 * tab — no token ever travels in the URL or sits in Web Storage.
 *
 * There's no client-readable signal for an HttpOnly cookie, so the refresh
 * is attempted unconditionally; when it fails (no cookie, expired, revoked,
 * or the backend unreachable) the visitor lands on /login with the attempted
 * destination preserved in navigation state — no toast, since a first-time
 * visitor was never going to be recognised anyway.
 *
 * On every route entry afterwards (e.g. into /form-builder) the token is
 * renewed if it is about to expire, so the page's first requests don't each
 * hit a 401 first.
 */
export function RequireAuth({ children }: RequireAuthProps) {
  const authenticated = useAppSelector(selectIsAuthenticated);
  const dispatch = useAppDispatch();
  const location = useLocation();
  const checked = useRef(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    purgeLegacyTokenStorage();

    if (authenticated) {
      setReady(true);
      return;
    }

    const bootstrap = async () => {
      if ((await refreshAccessToken()) !== 'refreshed') return;
      const session = await getSession();
      if (session) {
        sessionStorage.removeItem('ancile_auth_pending');
        dispatch(sessionEstablished(session));
      }
    };
    // Backend unreachable — never fabricate a session; /login it is.
    bootstrap()
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (ready && authenticated) void ensureFreshAccessToken();
  }, [ready, authenticated, location.pathname]);

  if (!ready) return null;

  if (!authenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <>{children}</>;
}
