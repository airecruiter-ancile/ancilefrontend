import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { getJwtToken, getSession } from '@/features/auth/api';
import { accessTokenSet, selectIsAuthenticated, sessionEstablished, stubSession } from '@/features/auth/authSlice';

interface RequireAuthProps {
  children: ReactNode;
}

/**
 * Session guard. On first mount it calls GET /auth/me to rehydrate the Redux
 * session from the backend cookie (set after the Azure AD OAuth callback). Once
 * the check resolves, unauthenticated visitors are redirected to /login with
 * the attempted destination preserved in navigation state.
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

    if (authenticated) {
      setReady(true);
      return;
    }

    getSession()
      .then(async (session) => {
        if (session) {
          sessionStorage.removeItem('ancile_auth_pending');
          dispatch(sessionEstablished(session));
          try {
            const token = await getJwtToken();
            if (token) dispatch(accessTokenSet(token));
          } catch {
            // Token fetch failed; protected API calls will return 401 until the user re-authenticates
          }
        }
      })
      .catch(() => {
        // Backend unreachable in local dev — use the stub session so the full
        // UI is testable without a running backend (Phase 1 mock-DB mode).
        if (import.meta.env.DEV) {
          dispatch(sessionEstablished(stubSession));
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
