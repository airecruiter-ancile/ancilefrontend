import { Bell, Menu } from 'lucide-react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  mobileSidebarToggled,
  selectSidebarCollapsed,
  sidebarToggled,
} from '@/features/ui/uiSlice';

export function TopBar() {
  const collapsed = useAppSelector(selectSidebarCollapsed);
  const dispatch = useAppDispatch();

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
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-expanded={!collapsed}
          onClick={handleToggleNav}
        >
          <Menu className="h-5 w-5" />
        </Button>

      </div>

      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" aria-label="Notifications">
          <Bell className="h-5 w-5" />
        </Button>
      </div>
    </header>
  );
}
