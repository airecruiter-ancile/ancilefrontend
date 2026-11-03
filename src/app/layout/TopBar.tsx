import { ArrowLeft, Menu } from 'lucide-react';
import { matchPath, useLocation, useNavigate } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import {
  mobileSidebarToggled,
  selectSidebarCollapsed,
  sidebarToggled,
} from '@/features/ui/uiSlice';

/**
 * Routes reached by drilling down from a list/main page (a "detail" page) —
 * the only ones that get a Back button here. Every other route is a flat
 * top-level list/page with no natural "back", so this stays an explicit
 * allowlist rather than e.g. "any route with more than one path segment".
 */
const DETAIL_PAGE_PATTERNS = ['/clients/:clientId', '/companies/:companyId'];

/**
 * Pages reached from one specific listing page, where Back should always
 * return there — not `navigate(-1)`, which can land somewhere unexpected if
 * this page was opened directly rather than by clicking through from the
 * list (a resumed link, a reload after the history entry is gone, etc.).
 */
const BACK_TO_LIST_ROUTES: Record<string, string> = {
  '/onboarding': '/onboarding-requests',
  '/onboarding-requests/staging/:stagingRequestId/retry': '/onboarding-requests',
  '/onboarding-requests/:id/resolve-conflict': '/onboarding-requests',
};

export function TopBar() {
  const collapsed = useAppSelector(selectSidebarCollapsed);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  const backToListTarget = Object.entries(BACK_TO_LIST_ROUTES).find(
    ([pattern]) => matchPath(pattern, location.pathname) !== null,
  )?.[1];
  const isDetailPage =
    backToListTarget !== undefined ||
    DETAIL_PAGE_PATTERNS.some((pattern) => matchPath(pattern, location.pathname) !== null);

  const handleToggleNav = () => {
    // md breakpoint = 768px. Desktop collapses to icon rail; mobile opens the drawer.
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches) {
      dispatch(sidebarToggled());
    } else {
      dispatch(mobileSidebarToggled());
    }
  };

  return (
    <header
      className="sticky top-0 z-20 flex items-center justify-between border-b bg-background/95 px-4 backdrop-blur md:px-6"
      style={{ height: 'var(--topbar-height)' }}
    >
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-expanded={!collapsed}
          onClick={handleToggleNav}
        >
          <Menu className="h-5 w-5" />
        </Button>

        {isDetailPage && (
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-muted-foreground hover:text-foreground"
            onClick={() => (backToListTarget ? navigate(backToListTarget) : navigate(-1))}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back
          </Button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <NotificationBell />
      </div>
    </header>
  );
}
