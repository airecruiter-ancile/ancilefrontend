import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';

import { RouteFallback } from '@/components/RouteFallback';
import { useGetDisplaySettingsQuery } from '@/features/settings/api';

/**
 * Settings → "Show Queue Log" off hides the page for everyone: its sidebar
 * entry disappears (Sidebar.tsx) and a direct /queue-log visit goes back to
 * the dashboard. If the setting can't be read, the page stays reachable.
 */
export function RequireQueueLogShown({ children }: { children: ReactNode }) {
  const { data, isLoading } = useGetDisplaySettingsQuery();
  if (isLoading) return <RouteFallback />;
  if (data?.showQueueLog === false) return <Navigate to="/" replace />;
  return <>{children}</>;
}
