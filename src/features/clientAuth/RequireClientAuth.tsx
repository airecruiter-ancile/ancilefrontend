import type { ReactNode } from 'react';
import { createContext, useContext, useState } from 'react';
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
 * (set by client/login), and who signed in is what the login response
 * returned (`getClientSession`). Nobody signed in → `/login` (which lands on
 * the same User tab). An expired cookie surfaces as a 401 on the dashboard's
 * own calls, which sends the user back to `/login` (see clientAuth/api.ts).
 */
export function RequireClientAuth({ children }: RequireClientAuthProps) {
  const [session] = useState<ClientSession | null>(getClientSession);

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  return <ClientAuthContext.Provider value={{ session }}>{children}</ClientAuthContext.Provider>;
}
