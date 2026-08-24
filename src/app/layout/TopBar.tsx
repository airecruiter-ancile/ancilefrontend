import { Bell, Menu, Search } from 'lucide-react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { selectSession } from '@/features/auth/authSlice';
import {
  mobileSidebarToggled,
  selectSidebarCollapsed,
  sidebarToggled,
} from '@/features/ui/uiSlice';

export function TopBar() {
  const session = useAppSelector(selectSession);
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
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b bg-background/95 px-4 backdrop-blur md:px-6">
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

        <div className="relative hidden md:block">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            placeholder="Search clients, subscriptions…"
            className="w-80 pl-9"
            aria-label="Search"
          />
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" aria-label="Notifications">
          <Bell className="h-5 w-5" />
        </Button>
        <div className="hidden text-right text-xs leading-tight md:block">
          <div className="font-semibold text-foreground">
            {session?.displayName ?? 'Signed out'}
          </div>
          <div className="text-muted-foreground">{session?.roles[0] ?? '—'}</div>
        </div>
        <Avatar>
          <AvatarFallback>{session?.initials ?? '?'}</AvatarFallback>
        </Avatar>
      </div>
    </header>
  );
}
