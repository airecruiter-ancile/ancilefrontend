import { Suspense, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';

import { useAppSelector } from '@/app/hooks';
import { Sidebar } from '@/app/layout/Sidebar';
import { TopBar } from '@/app/layout/TopBar';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { RouteFallback } from '@/components/RouteFallback';
import { useNotificationSocket } from '@/features/notifications/useNotificationSocket';
import { useGetDateTimeFormatQuery } from '@/features/settings/api';
import { selectSidebarCollapsed } from '@/features/ui/uiSlice';
import { setGlobalDateTimeFormat } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * Persistent shell wrapping every route. Sidebar + topbar are shared;
 * <Outlet /> renders the current route's lazy component inside a
 * Suspense boundary (constitution: no route without lazy loading and skeleton
 * fallback).
 */
export function AppShell() {
  const collapsed = useAppSelector(selectSidebarCollapsed);
  const location = useLocation();
  useNotificationSocket();

  // Fetched once per session (RTK Query's own 5-minute cache, same as every
  // other query) and pushed into formatDate()'s module-level default —
  // every page's own formatDate(x) call then reflects the admin's chosen
  // Date/Time format with no per-page changes. See lib/format.ts's own doc
  // comment on setGlobalDateTimeFormat for why this is a plain module cache
  // rather than a React context (formatDate is called from far outside any
  // Provider tree, e.g. table cell renderers).
  const dateTimeFormatQ = useGetDateTimeFormatQuery();
  useEffect(() => {
    if (dateTimeFormatQ.data) {
      setGlobalDateTimeFormat(dateTimeFormatQ.data.dateFormat, dateTimeFormatQ.data.timeFormat);
    }
  }, [dateTimeFormatQ.data]);

  return (
    <div className="h-screen overflow-hidden bg-background">
      <Sidebar />
      <div className={cn('h-full flex flex-col transition-[padding] duration-200', collapsed ? 'md:pl-16' : 'md:pl-64')}>
        <TopBar />
        <div className="flex-1 min-h-0 overflow-hidden">
          <main className="h-full mx-auto max-w-[1600px] p-4 md:p-6 overflow-y-auto scrollbar-hide">
            <ErrorBoundary key={location.key}>
              <Suspense fallback={<RouteFallback />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </div>
  );
}
