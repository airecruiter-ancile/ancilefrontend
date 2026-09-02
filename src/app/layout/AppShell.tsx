import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';

import { useAppSelector } from '@/app/hooks';
import { Sidebar } from '@/app/layout/Sidebar';
import { TopBar } from '@/app/layout/TopBar';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { RouteFallback } from '@/components/RouteFallback';
import { ToastRegion } from '@/components/ToastRegion';
import { Toaster } from '@/components/ui/sonner';
import { selectSidebarCollapsed } from '@/features/ui/uiSlice';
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
      <ToastRegion />
      <Toaster />
    </div>
  );
}
