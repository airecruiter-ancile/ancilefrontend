import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { useAppSelector } from '@/app/hooks';
import { selectIsAuthenticated } from '@/features/auth/authSlice';

interface RequireAuthProps {
  children: ReactNode;
}

/**
 * Session guard. Redirects to `/login` when no session exists, preserving the
 * attempted destination in navigation state so the login flow can bounce back.
 */
export function RequireAuth({ children }: RequireAuthProps) {
  const authenticated = useAppSelector(selectIsAuthenticated);
  const location = useLocation();

  if (!authenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <>{children}</>;
}
