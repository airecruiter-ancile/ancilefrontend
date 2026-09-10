import type { ReactNode } from 'react';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';

import { getClientSession, type ClientSession } from '@/features/clientAuth/api';
import { clearStoredClientToken, getStoredClientToken } from '@/features/clientAuth/clientTokenStorage';

interface ClientAuthContextValue {
  session: ClientSession;
  accessToken: string;
}

// Own tiny context, not a Redux slice — this guards exactly one page, so
// growing the global staff-shaped authSlice for it isn't worth the coupling.
const ClientAuthContext = createContext<ClientAuthContextValue | null>(null);

/** The signed-in ClientUser + their bearer token, for use inside
 * `RequireClientAuth`'s children (e.g. to call `changeClientPassword`). */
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
 * (staff) but independent: reads its own token key
 * (`clientTokenStorage`), calls `GET auth/client-me` (not `/auth/me`), and
 * redirects to `/login` (which lands on the same User tab) rather than
 * establishing any Redux session.
 */
export function RequireClientAuth({ children }: RequireClientAuthProps) {
  const checked = useRef(false);
  const [session, setSession] = useState<ClientSession | null>(null);
  const [ready, setReady] = useState(false);
  const token = getStoredClientToken();

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;

    if (!token) {
      setReady(true);
      return;
    }

    getClientSession(token)
      .then((result) => {
        if (result === null) {
          clearStoredClientToken();
        }
        setSession(result);
      })
      .catch(() => setSession(null))
      .finally(() => setReady(true));
  }, [token]);

  if (!ready) return null;

  if (!token || !session) {
    return <Navigate to="/login" replace />;
  }

  return (
    <ClientAuthContext.Provider value={{ session, accessToken: token }}>
      {children}
    </ClientAuthContext.Provider>
  );
}
