import type { ReactNode } from 'react';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';

import { getClientSession, type ClientSession } from '@/features/clientAuth/api';

interface ClientAuthContextValue {
  session: ClientSession;
}

// Own tiny context, not a Redux slice — this guards exactly one page, so
// growing the global staff-shaped authSlice for it isn't worth the coupling.
const ClientAuthContext = createContext<ClientAuthContextValue | null>(null);

/** The signed-in ClientUser, for use inside `RequireClientAuth`'s children. */
// eslint-disable-next-line react-refresh/only-export-components
export function useClientSession(): ClientAuthContextValue {
  const value = useContext(ClientAuthContext);
  if (value === null) {
    throw new Error('useClientSession must be used within RequireClientAuth');
  }
  return value;
}

interface RequireClientAuthProps {
  children: ReactNode;
}

/**
 * Session guard for the ClientUser dashboard — parallel to `RequireAuth`
 * (staff) but independent: the session is the backend's httpOnly cookie
 * (set by client-login), so this just asks `GET auth/client-me` who is
 * signed in and redirects to `/login` (which lands on the same User tab)
 * when nobody is, rather than establishing any Redux session.
 */
export function RequireClientAuth({ children }: RequireClientAuthProps) {
  const checked = useRef(false);
  const [session, setSession] = useState<ClientSession | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;

    getClientSession()
      .then(setSession)
      .catch(() => setSession(null))
      .finally(() => setReady(true));
  }, []);

  if (!ready) return null;

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  return <ClientAuthContext.Provider value={{ session }}>{children}</ClientAuthContext.Provider>;
}
