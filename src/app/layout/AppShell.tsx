import { Suspense, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Sidebar } from '@/app/layout/Sidebar';
import { TopBar } from '@/app/layout/TopBar';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { RouteFallback } from '@/components/RouteFallback';
import { IdleSessionGuard } from '@/features/auth/IdleSessionGuard';
import { useNotificationSocket } from '@/features/notifications/useNotificationSocket';
import { useGetDisplaySettingsQuery } from '@/features/settings/api';
import { selectSidebarCollapsed, sidebarCollapseSet } from '@/features/ui/uiSlice';
import { setGlobalDateTimeFormat } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * Persistent shell wrapping every route. Sidebar + topbar are shared;
 * <Outlet /> renders the current route's lazy component inside a
 * Suspense boundary (constitution: no route without lazy loading and skeleton
 * fallback).
 */
export function AppShell() {
  const dispatch = useAppDispatch();
  const collapsed = useAppSelector(selectSidebarCollapsed);
  const location = useLocation();
  useNotificationSocket();

  // Tablets / small laptops (md–lg): the full 256px sidebar would leave the
  // page ~500px, so it starts as the icon rail there (the menu button still
  // expands it); from lg it starts expanded again.
  useEffect(() => {
    const narrow = window.matchMedia('(max-width: 1023px)');
    const apply = () => dispatch(sidebarCollapseSet(narrow.matches));
    apply();
    narrow.addEventListener('change', apply);
    return () => narrow.removeEventListener('change', apply);
  }, [dispatch]);

  // Fetched once per session (RTK Query's own 5-minute cache, same as every
  // other query) and pushed into formatDate()'s module-level default —
  // every page's own formatDate(x) call then reflects the admin's chosen
  // Date/Time format with no per-page changes. See lib/format.ts's own doc
  // comment on setGlobalDateTimeFormat for why this is a plain module cache
  // rather than a React context (formatDate is called from far outside any
  // Provider tree, e.g. table cell renderers).
  // settings/display (no settings permission needed). Set during render —
  // not in an effect — so the page below formats with the new value on the
  // very render the setting arrives; `formatKey` then re-mounts the page so
  // already-rendered dates pick it up too.
  const display = useGetDisplaySettingsQuery().data;
  if (display) {
    setGlobalDateTimeFormat(display.dateFormat, display.timeFormat);
  }
  const formatKey = display ? `${display.dateFormat}-${display.timeFormat}` : 'default';

  return (
    <div className="h-viewport overflow-hidden bg-background">
      <Sidebar />
      <div className={cn('h-full flex flex-col transition-[padding] duration-200', collapsed ? 'md:pl-16' : 'md:pl-64')}>
        <TopBar />
        <div className="flex-1 min-h-0 overflow-hidden">
          <main className="h-full mx-auto max-w-[1600px] p-4 md:p-6 overflow-y-auto scrollbar-hide">
            <ErrorBoundary key={`${location.key}-${formatKey}`}>
              <Suspense fallback={<RouteFallback />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </main>
        </div>
      </div>
      <IdleSessionGuard />
    </div>
  );
}
